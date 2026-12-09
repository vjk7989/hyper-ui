import type {
  RequestPermissionRequest,
  RequestPermissionResponse,
  SessionUpdate,
  StopReason,
  ToolCall,
  ToolCallContent,
  ToolCallUpdate,
  ToolKind as AcpToolKind,
} from '@agentclientprotocol/sdk';
import type { PermissionOption, PermissionOutcome, ToolKind } from '@studio/events';

import type { EventLog, EventPresentation } from '../event-log.js';

const BLOCK_SLOT = 'acp';

const KINDS: Readonly<Record<AcpToolKind, ToolKind>> = {
  read: 'read',
  edit: 'edit',
  delete: 'delete',
  move: 'move',
  search: 'search',
  execute: 'execute',
  think: 'think',
  fetch: 'fetch',
  switch_mode: 'other',
  other: 'other',
};

/** `EventLog` asks for a tool's kind by name alone, so the translator sets it just before announcing. */
export class AcpPresentation implements EventPresentation {
  private kind: ToolKind = 'other';

  use(kind: AcpToolKind | null | undefined): void {
    this.kind = KINDS[kind ?? 'other'];
  }

  present(name: string) {
    return { name, kind: this.kind, title: name };
  }

  resultLanguage(kind: ToolKind): string {
    return kind === 'execute' ? 'shell' : 'plaintext';
  }

  diffStats(): { additions?: number; deletions?: number } {
    return {};
  }
}

export function turnOutcome(stopReason: StopReason): { stopReason: 'completed' | 'interrupted' | 'error'; isError: boolean } {
  if (stopReason === 'end_turn') return { stopReason: 'completed', isError: false };
  if (stopReason === 'cancelled') return { stopReason: 'interrupted', isError: false };
  return { stopReason: 'error', isError: true };
}

function resultText(content: ToolCallContent[] | null | undefined): string | undefined {
  const text = (content ?? []).flatMap((part) => (part.type === 'content' && part.content.type === 'text' ? [part.content.text] : [])).join('\n');
  return text === '' ? undefined : text;
}

interface Parked {
  toolCallId: string;
  options: PermissionOption[];
  kinds: Map<string, PermissionOption['kind']>;
  parkedAt: number;
  resolve: (response: RequestPermissionResponse) => void;
}

export interface AcpTranslator {
  readonly pending: number;
  update(update: SessionUpdate): void;
  permission(request: RequestPermissionRequest): Promise<RequestPermissionResponse>;
  respond(requestId: string, optionId: string): boolean;
  cancelPending(): void;
  endTurn(): void;
}

export function createAcpTranslator(log: EventLog, presentation: AcpPresentation): AcpTranslator {
  const parked = new Map<string, Parked>();
  let requests = 0;

  const closeOpenBlock = (): void => {
    const blockId = log.currentBlock(BLOCK_SLOT);
    if (blockId === undefined) return;
    log.push(log.blockKind(BLOCK_SLOT) === 'thinking' ? { type: 'thinking.end', blockId, text: '' } : { type: 'text.end', blockId, text: '' });
    log.closeBlock(BLOCK_SLOT);
  };

  const chunk = (kind: 'text' | 'thinking', content: { type: string; text?: string }): void => {
    if (content.type !== 'text' || content.text === undefined) {
      log.noteUnmapped(`${kind}:${content.type}`);
      return;
    }
    if (log.currentBlock(BLOCK_SLOT) !== undefined && log.blockKind(BLOCK_SLOT) !== kind) closeOpenBlock();
    let blockId = log.currentBlock(BLOCK_SLOT);
    if (blockId === undefined) {
      blockId = log.openBlock(BLOCK_SLOT, kind);
      log.push(kind === 'text' ? { type: 'text.start', blockId } : { type: 'thinking.start', blockId });
    }
    log.push(kind === 'text' ? { type: 'text.delta', blockId, delta: content.text } : { type: 'thinking.delta', blockId, delta: content.text });
  };

  const announce = (toolCallId: string, title: string | null | undefined, kind: AcpToolKind | null | undefined, input: unknown, status: ToolCall['status'] | null, source: 'stream' | 'permission'): void => {
    closeOpenBlock();
    presentation.use(kind);
    log.ensureToolStart(toolCallId, title ?? 'Tool', input, status ?? 'pending', source === 'permission' ? { source, approvalOnly: true } : { source });
  };

  const toolUpdate = (call: ToolCallUpdate): void => {
    const id = call.toolCallId;
    if (!log.hasAnnounced(id)) announce(id, call.title, call.kind, call.rawInput, call.status, 'stream');
    if (log.hasEnded(id)) return;
    if (call.status === 'completed' || call.status === 'failed') {
      log.endTool(id, call.status, { result: resultText(call.content), isError: call.status === 'failed' });
      return;
    }
    log.push({
      type: 'tool.update',
      toolCallId: id,
      ...(call.status ? { status: call.status } : {}),
      ...(call.title ? { title: call.title } : {}),
      ...(call.rawInput !== undefined ? { input: call.rawInput } : {}),
    });
  };

  const settle = (requestId: string, entry: Parked): void => {
    parked.delete(requestId);
    log.releaseTurnSilence();
    log.addWaited(entry.toolCallId, Date.now() - entry.parkedAt);
  };

  return {
    get pending() {
      return parked.size;
    },

    update(update) {
      switch (update.sessionUpdate) {
        case 'agent_message_chunk':
          chunk('text', update.content);
          return;
        case 'agent_thought_chunk':
          chunk('thinking', update.content);
          return;
        case 'tool_call':
          announce(update.toolCallId, update.title, update.kind, update.rawInput, update.status, 'stream');
          return;
        case 'tool_call_update':
          toolUpdate(update);
          return;
        default:
          log.noteUnmapped(update.sessionUpdate);
      }
    },

    permission(request) {
      const call = request.toolCall;
      if (!log.hasAnnounced(call.toolCallId)) announce(call.toolCallId, call.title, call.kind, call.rawInput, 'pending', 'permission');
      const hasRejectOnce = request.options.some((option) => option.kind === 'reject_once');
      const options: PermissionOption[] = request.options
        .filter((option) => !(hasRejectOnce && option.kind === 'reject_always'))
        .map((option) => ({ optionId: option.optionId, label: option.name, kind: option.kind === 'reject_always' ? 'reject_once' : option.kind }));
      const requestId = `acp-${++requests}`;
      log.push({
        type: 'permission.requested',
        requestId,
        toolCallId: call.toolCallId,
        toolName: log.toolName(call.toolCallId) ?? 'Tool',
        ...(call.title ? { title: call.title } : {}),
        input: call.rawInput,
        options,
      });
      log.holdTurnSilence();
      return new Promise((resolve) => {
        parked.set(requestId, {
          toolCallId: call.toolCallId,
          options,
          kinds: new Map(options.map((option) => [option.optionId, option.kind])),
          parkedAt: Date.now(),
          resolve,
        });
      });
    },

    respond(requestId, optionId) {
      const entry = parked.get(requestId);
      const kind = entry?.kinds.get(optionId);
      if (entry === undefined || kind === undefined) return false;
      settle(requestId, entry);
      const outcome: PermissionOutcome = kind === 'reject_once' ? 'deny' : kind;
      log.push({ type: 'permission.resolved', requestId, toolCallId: entry.toolCallId, outcome, optionId });
      if (outcome === 'deny') log.endTool(entry.toolCallId, 'denied', { errorMessage: 'Denied by user' });
      entry.resolve({ outcome: { outcome: 'selected', optionId } });
      return true;
    },

    cancelPending() {
      for (const [requestId, entry] of [...parked]) {
        settle(requestId, entry);
        log.push({ type: 'permission.resolved', requestId, toolCallId: entry.toolCallId, outcome: 'canceled' });
        log.endTool(entry.toolCallId, 'canceled', { errorMessage: 'Canceled' });
        entry.resolve({ outcome: { outcome: 'cancelled' } });
      }
    },

    endTurn() {
      closeOpenBlock();
      log.cancelOpenToolCalls('Canceled');
    },
  };
}
