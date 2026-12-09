import type { HarnessId } from './models.js';

export const ACP_AGENT_IDS = ['gemini', 'qwen', 'kimi', 'opencode', 'copilot', 'pi'] as const;
export type AcpAgentId = (typeof ACP_AGENT_IDS)[number];
export type AgentCatalogId = 'claude' | 'codex' | AcpAgentId;

export interface DetectedAgent {
  id: AgentCatalogId;
  harness: HarnessId;
  status: 'installed' | 'npx' | 'missing' | 'broken';
  version?: string;
  via?: 'path' | 'npx';
}

export type KeyKind = 'anthropic' | 'anthropic-compatible' | 'openai' | 'openai-compatible' | 'gemini';
export type KeySlot = 'claude' | 'codex' | AcpAgentId;

/** Never carries the secret. */
export interface KeySummary {
  slot: KeySlot;
  kind: KeyKind;
  hint: string;
  baseUrl?: string;
  model?: string;
  addedAt: number;
}

export interface SaveKeyRequest {
  kind: KeyKind;
  secret: string;
  baseUrl?: string;
  model?: string;
  engine?: 'opencode' | 'pi';
}

export type SaveKeyResult =
  | { ok: true; keys: KeySummary[] }
  | { ok: false; reason: 'encryption-unavailable' | 'invalid' };

export type ConnectionTestOutcome = 'ok' | 'missing' | 'auth' | 'unreachable' | 'timeout' | 'model-not-found' | 'error';

export interface ConnectionTest {
  outcome: ConnectionTestOutcome;
  version?: string;
  modelCount?: number;
  elapsedMs: number;
}

export interface EngineTarget {
  harness: HarnessId;
  acpAgent?: AcpAgentId;
}

export function keySlotFor(kind: KeyKind, engine?: 'opencode' | 'pi'): KeySlot {
  switch (kind) {
    case 'anthropic':
    case 'anthropic-compatible':
      return 'claude';
    case 'openai':
      return 'codex';
    case 'gemini':
      return 'gemini';
    case 'openai-compatible':
      return engine ?? 'opencode';
  }
}
