import { ACP_AGENT_IDS, IPC_INVOKE, isRecord, keySlotFor, type AgentCatalogId, type ConnectionTest, type DetectedAgent, type KeyKind, type KeySlot, type SaveKeyResult } from '@studio/events';
import { probeAcp } from '../agent-host/acp/probe.js';
import { handle } from '../ipc/bridge.js';
import { log } from '../log/index.js';
import { capture } from '../telemetry/index.js';
import { detectAgents, npxAvailable } from './detect.js';
import { removeCodexKeyHome, useKeyStore } from './key-env.js';
import { testKey } from './key-test.js';
import { type Cipher, createKeyStore } from './keys.js';

const logger = log('engines');

const KEY_KINDS: readonly KeyKind[] = ['anthropic', 'anthropic-compatible', 'openai', 'openai-compatible', 'gemini'];
const KEY_SLOTS: readonly KeySlot[] = ['claude', 'codex', ...ACP_AGENT_IDS];

export function registerEngines(cipher: Cipher) {
  const keys = createKeyStore(cipher);
  useKeyStore(keys);
  let reported: DetectedAgent[] | undefined;

  handle(IPC_INVOKE.enginesDetect, async (_event, request?: { refresh?: boolean }): Promise<DetectedAgent[]> => {
    const started = Date.now();
    const agents = await detectAgents({ refresh: isRecord(request) && request.refresh === true });
    if (agents !== reported) {
      reported = agents;
      const found = agents.filter((agent) => agent.status === 'installed' || agent.status === 'npx').length;
      capture('engines_detected', { found_count: found, npx_available: await npxAvailable(), elapsed_ms: Date.now() - started });
      logger.info('engines detected', { found });
    }
    return agents;
  });

  handle(IPC_INVOKE.keysList, () => keys.list());

  handle(IPC_INVOKE.keysSave, (_event, request: unknown): SaveKeyResult => {
    if (!isRecord(request) || !KEY_KINDS.includes(request['kind'] as KeyKind) || typeof request['secret'] !== 'string') {
      return { ok: false, reason: 'invalid' };
    }
    const kind = request['kind'] as KeyKind;
    const engine = request['engine'] === 'opencode' || request['engine'] === 'pi' ? request['engine'] : undefined;
    const result = keys.save({
      kind,
      secret: request['secret'],
      ...(engine === undefined ? {} : { engine }),
      ...(typeof request['baseUrl'] === 'string' ? { baseUrl: request['baseUrl'] } : {}),
      ...(typeof request['model'] === 'string' ? { model: request['model'] } : {}),
    });
    if (result.ok) capture('api_key_saved', { key_kind: kind, slot: keySlotFor(kind, engine) });
    else logger.warn('key not saved', { reason: result.reason });
    return result;
  });

  handle(IPC_INVOKE.keysRemove, (_event, request: unknown) => {
    const slot = isRecord(request) ? (request['slot'] as KeySlot) : undefined;
    if (slot === undefined || !KEY_SLOTS.includes(slot)) return keys.list();
    const had = keys.secretFor(slot) !== undefined;
    const next = keys.remove(slot);
    if (slot === 'codex') removeCodexKeyHome();
    if (had) capture('api_key_removed', { slot });
    return next;
  });

  handle(IPC_INVOKE.enginesTest, async (_event, request: unknown): Promise<ConnectionTest> => {
    const agent = isRecord(request) ? (request['agent'] as AgentCatalogId) : undefined;
    if (agent !== 'claude' && agent !== 'codex' && !ACP_AGENT_IDS.includes(agent as never)) return { outcome: 'error', elapsedMs: 0 };
    const result = await testEngine(agent!);
    capture('connection_tested', { target: 'cli', agent: agent!, key_kind: null, outcome: result.outcome, elapsed_ms: result.elapsedMs });
    return result;
  });

  handle(IPC_INVOKE.keysTest, async (_event, request: unknown): Promise<ConnectionTest> => {
    const slot = isRecord(request) ? (request['slot'] as KeySlot) : undefined;
    const summary = slot === undefined ? undefined : keys.list().find((key) => key.slot === slot);
    const secret = summary === undefined ? undefined : keys.secretFor(summary.slot);
    if (summary === undefined || secret === undefined) return { outcome: 'missing', elapsedMs: 0 };
    const result = await testKey({ kind: summary.kind, secret, baseUrl: summary.baseUrl, model: summary.model });
    capture('connection_tested', { target: 'key', agent: null, key_kind: summary.kind, outcome: result.outcome, elapsed_ms: result.elapsedMs });
    return result;
  });

  return keys;
}

/** Claude and Codex have no ACP to speak: their test is the version probe detection already ran. */
async function testEngine(agent: AgentCatalogId): Promise<ConnectionTest> {
  if (agent !== 'claude' && agent !== 'codex') return probeAcp(agent);
  const started = Date.now();
  const found = (await detectAgents({ refresh: true })).find((candidate) => candidate.id === agent);
  const outcome = found === undefined || found.status === 'broken' ? 'error' : found.status === 'installed' || found.status === 'npx' ? 'ok' : 'missing';
  return { outcome, elapsedMs: Date.now() - started, ...(found?.version === undefined ? {} : { version: found.version }) };
}
