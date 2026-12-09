import { methods, type ContentBlock, type McpServer as AcpMcpServer, type SessionConfigOption, type StopReason } from '@agentclientprotocol/sdk';
import type {
  AcpAgentId,
  AgentConnection,
  EffortLevel,
  MidTurnPolicy,
  ModelChoice,
  ModelSelection,
  PermissionMode,
  PromptAttachment,
  PromptOrigin,
  QuestionAnswers,
  SessionErrorCode,
  StudioEvent,
  WelcomeProject,
} from '@studio/events';
import { modelSelectionFor } from '@studio/events';
import { t } from '@studio/i18n';
import { randomUUID } from 'node:crypto';

import { readProjectAttachment } from '../../images/store.js';
import { log as namedLog } from '../../log/index.js';
import type { AgentBackend, BackendState, ModelPick } from '../backend.js';
import { EventLog, SESSION_CLOSED, type SessionEndSummary, type TurnSummary } from '../event-log.js';
import { formatArtifactAttachments, resolveAttachments, splitAttachments } from '../prompt-content.js';
import { publishModelCatalog } from '../session-core.js';
import type { StudioToolSinks } from '../studio-tools.js';
import { spawnAcp, type AcpLaunch, type AcpProcess } from './spawn.js';
import { startAcpToolServer, type AcpToolServer } from './tools-server.js';
import { AcpPresentation, createAcpTranslator, turnOutcome, type AcpTranslator } from './translate.js';

const logger = namedLog('agent-host');

const AUTH_REQUIRED = -32000;
const ACP_PERMISSION_MODE: PermissionMode = 'default';

export interface AcpSessionOptions {
  readonly cwd: string;
  readonly acpAgent: AcpAgentId;
  readonly launch: () => Promise<AcpLaunch>;
  /** Called only when the agent lists this method and a key is in the environment. */
  readonly authMethodId?: string;
  readonly model?: string;
  readonly workspace?: WelcomeProject;
  /** The Project's canvas and setup tools, offered to the agent as an MCP server of this session's own. */
  readonly tools?: StudioToolSinks;
  readonly restoredEvents?: readonly StudioEvent[];
  /** The stored session to load; the agent may refuse it, and a fresh one starts. */
  readonly resumeSessionId?: string;
  readonly onSessionId?: (sessionId: string) => void;
  readonly onEvent: (event: StudioEvent) => void;
  readonly onState: (state: BackendState) => void;
  readonly onConnection: (state: AgentConnection) => void;
  readonly onTurnEnded?: (summary: TurnSummary) => void;
  readonly onTurnStarted?: (turnId: string, origin: PromptOrigin) => void;
  readonly onTurnStalled?: (turnId: string, silentMs: number) => void;
  readonly onEnded?: (end: SessionEndSummary) => void;
  readonly onError?: (code: SessionErrorCode, apiErrorStatus: number | null) => void;
  /** The child died under a live session; the host restarts it on the next prompt. */
  readonly onExited?: () => void;
}

function stoppedMessage(reason: StopReason): string {
  if (reason === 'max_tokens') return t('acp.error.stopped.maxTokens');
  if (reason === 'max_turn_requests') return t('acp.error.stopped.maxTurnRequests');
  return t('acp.error.stopped.refusal');
}

function modelOption(options: readonly SessionConfigOption[] | null | undefined): { id: string; current: string; choices: ModelChoice[] } | undefined {
  const option = options?.find((candidate) => candidate.category === 'model' && candidate.type === 'select');
  if (option === undefined || option.type !== 'select') return undefined;
  const choices = option.options.flatMap((entry) => ('group' in entry ? entry.options : [entry])).map((entry) => ({
    value: entry.value,
    displayName: entry.name,
    ...(entry.description ? { description: entry.description } : {}),
  }));
  return { id: option.id, current: option.currentValue, choices };
}

export class AcpSession implements AgentBackend {
  readonly id = `x${randomUUID()}`;
  readonly harness = 'acp' as const;
  readonly cwd: string;
  readonly midTurn: MidTurnPolicy = 'refuse';

  private readonly opts: AcpSessionOptions;
  private readonly log: EventLog;
  private readonly translator: AcpTranslator;
  private readonly createdAt = Date.now();
  private acp?: AcpProcess;
  private toolServer?: AcpToolServer;
  private sessionId?: string;
  private modelConfig?: { id: string; choices: ModelChoice[] };
  private canImage = false;
  private modelSelection: ModelSelection;
  private ready?: Promise<void>;
  private restored = false;
  /** Ignores the history an agent streams back while it loads a session: the transcript already holds it. */
  private replaying = false;
  private streaming = false;
  private closed = false;
  private failed = false;
  private interrupted = false;
  private turnOrigin: PromptOrigin = 'user';
  private lastState?: string;

  constructor(options: AcpSessionOptions) {
    this.opts = options;
    this.cwd = options.cwd;
    this.modelSelection = modelSelectionFor(options.model);
    const presentation = new AcpPresentation();
    this.log = new EventLog({
      sessionId: this.id,
      cwd: options.cwd,
      emit: options.onEvent,
      onTurnStarted: options.onTurnStarted,
      onTurnStalled: options.onTurnStalled,
      presentation,
    });
    this.translator = createAcpTranslator(this.log, presentation);
  }

  get events(): readonly StudioEvent[] {
    return this.log.events;
  }

  get isStreaming(): boolean {
    return this.streaming;
  }

  get needsAttention(): boolean {
    return this.translator.pending > 0;
  }

  get turnWaitedMs(): number {
    return this.log.turnWaitedMs;
  }

  get isTurnLive(): boolean {
    return this.log.isTurnLive;
  }

  get lastSeq(): number {
    return this.log.lastSeq;
  }

  eventsSince(sinceSeq?: number): StudioEvent[] {
    return this.log.since(sinceSeq);
  }

  welcome(workspace: WelcomeProject): void {
    this.log.push({ type: 'session.welcome', workspace });
  }

  get storedRows(): number {
    return this.log.storedRows;
  }

  open(): void {
    const rows = this.opts.restoredEvents;
    if (rows !== undefined && rows.length > 0 && this.opts.resumeSessionId !== undefined) {
      this.restored = true;
      this.log.restore(rows);
    }
    this.log.push({
      type: 'session.started',
      cwd: this.cwd,
      modelSelection: this.modelSelection,
      harnessId: 'acp',
      acpAgent: this.opts.acpAgent,
      permissionMode: ACP_PERMISSION_MODE,
    });
    this.connection('ok');
    if (!this.restored && this.opts.workspace) this.welcome(this.opts.workspace);
    this.ready = this.start().catch((error: unknown) => {
      if (this.closed) return;
      logger.warn('acp agent failed to start', { agent: this.opts.acpAgent, error: error instanceof Error ? error.message : 'unknown' });
      this.reportError('spawn_failed', t('acp.error.failedToStart'));
    });
  }

  private connection(status: AgentConnection['status']): void {
    this.opts.onConnection({ status, harness: 'acp', acpAgent: this.opts.acpAgent });
  }

  private reportError(code: SessionErrorCode, message: string): void {
    this.failed = true;
    if (code === 'cli_missing') this.connection('cli_missing');
    if (code === 'unauthenticated') this.connection('unauthenticated');
    this.log.push({ type: 'session.error', message, code });
    this.opts.onError?.(code, null);
  }

  private async start(): Promise<void> {
    const spawned = await spawnAcp(await this.opts.launch(), {
      onUpdate: (_sessionId, update) => {
        if (!this.replaying) this.translator.update(update);
      },
      onPermission: (request) => this.translator.permission(request),
    });
    if (spawned.status === 'missing') {
      this.reportError('cli_missing', t('acp.error.notFound'));
      return;
    }
    const acp = spawned.acp;
    this.acp = acp;
    void acp.exited.then(() => this.onExit());
    if (this.closed) return;

    const init = await acp.initialize();
    this.canImage = init.agentCapabilities?.promptCapabilities?.image === true;
    const { authMethodId } = this.opts;
    if (authMethodId !== undefined && init.authMethods?.some((method) => method.id === authMethodId)) {
      await acp.agent.request(methods.agent.authenticate, { methodId: authMethodId });
    }
    const toolServer = this.opts.tools === undefined ? undefined : await startAcpToolServer(this.opts.tools, this.id);
    if (this.closed) {
      await toolServer?.close();
      return;
    }
    this.toolServer = toolServer;
    const mcpServers = toolServer?.servers(init.agentCapabilities?.mcpCapabilities?.http === true) ?? [];
    const session = await this.openSession(acp, mcpServers, init.agentCapabilities?.loadSession === true);
    if (session === undefined) return;
    this.sessionId = session.sessionId;
    this.opts.onSessionId?.(session.sessionId);
    const models = modelOption(session.configOptions);
    if (models !== undefined) {
      this.modelConfig = { id: models.id, choices: models.choices };
      const wanted = this.opts.model;
      if (wanted !== undefined && wanted !== models.current && models.choices.some((choice) => choice.value === wanted)) {
        await this.setModel(wanted);
      } else {
        this.modelSelection = publishModelCatalog(this.log, models.choices, wanted, models.current, 'acp');
      }
    }
  }

  /** Loads the stored session when the agent can, else starts a fresh one and marks where its memory ends. */
  private async openSession(acp: AcpProcess, mcpServers: AcpMcpServer[], canLoad: boolean): Promise<{ sessionId: string; configOptions?: SessionConfigOption[] | null } | undefined> {
    const resume = this.opts.resumeSessionId;
    try {
      if (resume !== undefined && canLoad) {
        this.replaying = true;
        try {
          const loaded = await acp.agent.request(methods.agent.session.load, { sessionId: resume, cwd: this.cwd, mcpServers });
          return { sessionId: resume, configOptions: loaded?.configOptions };
        } catch (error) {
          if ((error as { code?: number }).code === AUTH_REQUIRED) throw error;
        } finally {
          this.replaying = false;
        }
      }
      const created = await acp.agent.request(methods.agent.session.new, { cwd: this.cwd, mcpServers });
      if (resume !== undefined && !this.restoredBoundary(resume)) this.log.push({ type: 'session.boundary', message: t('acp.session.reset'), threadId: resume });
      return created;
    } catch (error) {
      if ((error as { code?: number }).code !== AUTH_REQUIRED) throw error;
      this.reportError('unauthenticated', t('acp.error.signIn'));
      return undefined;
    }
  }

  private restoredBoundary(threadId: string): boolean {
    return this.opts.restoredEvents?.some((row) => row.type === 'session.boundary' && row.threadId === threadId) === true;
  }

  private onExit(): void {
    if (this.closed) return;
    this.failed = true;
    this.opts.onExited?.();
    this.finishTurn('provider_error', true, { code: 'spawn_failed', message: t('acp.error.stoppedUnexpectedly') });
  }

  prompt(
    text: string,
    attachments: PromptAttachment[] = [],
    context?: string,
    origin: PromptOrigin = 'user',
    display?: { origin: PromptOrigin; hidden?: true },
  ): boolean {
    if (this.closed || this.streaming) return false;
    const trimmed = text.trim();
    const resolved = resolveAttachments(splitAttachments(attachments).images, (id) => readProjectAttachment(this.cwd, id));
    const artifacts = formatArtifactAttachments(attachments);
    if (trimmed === '' && resolved.length === 0 && artifacts === '') return false;

    this.turnOrigin = origin;
    this.interrupted = false;
    this.log.beginTurn(origin);
    this.log.push({
      type: 'message.user',
      turnId: this.log.turnId,
      messageId: randomUUID(),
      text: trimmed,
      origin: display?.origin ?? origin,
      ...(display?.hidden === true ? { hidden: true as const } : {}),
      ...(attachments.length > 0 ? { attachments } : {}),
      ...(context === undefined || context === '' ? {} : { context }),
    });
    this.streaming = true;
    this.emitState();
    void this.run([trimmed, artifacts, context ?? ''].filter((part) => part !== '').join('\n\n'), resolved);
    return true;
  }

  private async run(text: string, images: readonly { bytes: Uint8Array; mediaType: string }[]): Promise<void> {
    await this.ready;
    const sessionId = this.sessionId;
    const acp = this.acp;
    if (this.closed || !this.log.isTurnLive) return;
    if (acp === undefined || sessionId === undefined || this.failed) {
      this.finishTurn('provider_error', true);
      return;
    }
    if (this.interrupted) {
      this.finishTurn('interrupted', false);
      return;
    }
    const prompt: ContentBlock[] = [
      { type: 'text', text },
      ...(this.canImage ? images.map((image) => ({ type: 'image' as const, data: Buffer.from(image.bytes).toString('base64'), mimeType: image.mediaType })) : []),
    ];
    try {
      const response = await acp.agent.request(methods.agent.session.prompt, { sessionId, prompt });
      const outcome = turnOutcome(response.stopReason);
      this.finishTurn(outcome.stopReason, outcome.isError, outcome.isError ? { code: 'unknown', message: stoppedMessage(response.stopReason) } : undefined);
    } catch (error) {
      if (this.closed) return;
      const code = (error as { code?: unknown }).code;
      if (code === AUTH_REQUIRED) this.finishTurn('provider_error', true, { code: 'unauthenticated', message: t('acp.error.signIn') });
      else this.finishTurn('provider_error', true, { code: typeof code === 'number' ? 'api_error' : 'spawn_failed', message: t('acp.error.stoppedUnexpectedly') });
    }
  }

  /** Reports once: a turn already ended (by an exit, say) finds no tally and does nothing. */
  private finishTurn(stopReason: string, isError: boolean, error?: { code: SessionErrorCode; message: string }): void {
    this.translator.cancelPending();
    this.translator.endTurn();
    const tally = this.log.turnTally();
    if (tally === undefined) return;
    if (error !== undefined && !this.closed) this.reportError(error.code, error.message);
    this.log.push({ type: 'turn.ended', turnId: tally.turnId, stopReason, isError, waitedMs: tally.waitedMs, filesChanged: tally.filesChanged });
    this.opts.onTurnEnded?.({ ...tally, origin: this.turnOrigin, stopReason });
    this.streaming = false;
    this.emitState(true);
  }

  async setPermissionMode(mode: PermissionMode): Promise<boolean> {
    return mode === ACP_PERMISSION_MODE;
  }

  respond(requestId: string, optionId: string, _answers?: QuestionAnswers): boolean {
    const accepted = this.translator.respond(requestId, optionId);
    if (accepted) this.emitState();
    return accepted;
  }

  answerQuestion(): boolean {
    return false;
  }

  async dismissQuestion(): Promise<boolean> {
    return false;
  }

  async setModel(model: string): Promise<ModelPick> {
    const acp = this.acp;
    const config = this.modelConfig;
    if (this.closed || acp === undefined || this.sessionId === undefined || config === undefined) return { accepted: false };
    if (!config.choices.some((choice) => choice.value === model)) return { accepted: false };
    try {
      await acp.agent.request(methods.agent.session.setConfigOption, { sessionId: this.sessionId, configId: config.id, value: model });
    } catch {
      return { accepted: false };
    }
    this.modelSelection = { kind: 'picked', model };
    this.log.push({ type: 'session.settings', models: config.choices, modelSelection: this.modelSelection });
    return { accepted: true };
  }

  async setEffort(_effort: EffortLevel | null): Promise<void> {}

  async interrupt(): Promise<void> {
    this.interrupted = true;
    this.translator.cancelPending();
    const acp = this.acp;
    if (acp === undefined || this.sessionId === undefined) return;
    await acp.agent.notify(methods.agent.session.cancel, { sessionId: this.sessionId }).catch(() => undefined);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.translator.cancelPending();
    this.log.closeFileChanges();
    this.log.settleStreamedBlocks();
    const wasStreaming = this.streaming;
    const killed = this.log.turnTally();
    if (killed !== undefined) this.opts.onTurnEnded?.({ ...killed, origin: this.turnOrigin, stopReason: SESSION_CLOSED });
    this.opts.onEnded?.({
      reason: this.failed ? 'error' : wasStreaming ? 'interrupted' : 'completed',
      durationMs: Date.now() - this.createdAt,
      turnCount: this.log.turnCount,
    });
    await this.acp?.close();
    await this.toolServer?.close();
    this.streaming = false;
    this.emitState(true);
  }

  private emitState(turnEnding = false): void {
    const state: BackendState = {
      isStreaming: this.streaming,
      midTurn: this.midTurn,
      needsAttention: this.needsAttention,
      turnWaitedMs: this.turnWaitedMs,
      isTurnLive: this.isTurnLive,
    };
    const key = JSON.stringify(state);
    if (!turnEnding && key === this.lastState) return;
    this.lastState = key;
    this.opts.onState({ ...state, ...(turnEnding ? { turnEnding: true } : {}) });
  }
}
