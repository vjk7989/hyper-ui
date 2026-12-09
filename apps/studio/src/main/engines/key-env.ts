import type { AcpAgentId, HarnessId, KeySlot, KeySummary } from '@studio/events';
import type { TelemetryProperties } from '../telemetry/events.js';
import { mkdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { stateRoot } from '../state/root.js';
import { envWithout } from '../env/child.js';
import type { Env } from '../env/shell-env.js';
import type { KeyStore } from './keys.js';

const CLAUDE_CREDENTIAL_VARS = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL'] as const;

let active: Pick<KeyStore, 'list' | 'secretFor'> | undefined;

export function useKeyStore(store: Pick<KeyStore, 'list' | 'secretFor'>): void {
  active = store;
}

function hasStoredKey(slot: KeySlot): boolean {
  return active?.list().some((key) => key.slot === slot) ?? false;
}

/** `via` comes from what main knows: a stored key for the slot, else an ACP agent is a CLI, else the subscription. */
export function engineSelection(harness: HarnessId, acpAgent: AcpAgentId | undefined, source: 'onboarding' | 'settings' | 'composer' = 'settings'): TelemetryProperties<'engine_selected'> {
  const agent = harness === 'acp' ? (acpAgent ?? null) : null;
  const slot: KeySlot | undefined = harness === 'acp' ? acpAgent : harness;
  const via = slot !== undefined && hasStoredKey(slot) ? 'api_key' : harness === 'acp' ? 'cli' : 'subscription';
  return { harness, agent, source, via };
}

export function storedClaudeKey(): KeySummary | undefined {
  return active?.list().find((key) => key.slot === 'claude');
}

/** A stored key replaces the login for its slot. The compatible kind sets the base URL and the token together or neither; a lone one would send the token to api.anthropic.com or the key to a stranger. */
export function claudeKeyedEnv(env: Env): Env {
  const key = storedClaudeKey();
  const secret = key === undefined ? undefined : active?.secretFor('claude');
  if (key === undefined || secret === undefined) return env;
  const clean = envWithout(env, CLAUDE_CREDENTIAL_VARS);
  if (key.kind === 'anthropic') return { ...clean, ANTHROPIC_API_KEY: secret };
  if (key.baseUrl === undefined) return env;
  return { ...clean, ANTHROPIC_BASE_URL: key.baseUrl, ANTHROPIC_AUTH_TOKEN: secret };
}

export interface CodexKeyMode {
  codexHome: string;
  apiKey: string;
}

/** Key mode runs Codex in a private home so the key's login never overwrites the user's `~/.codex`; their config.toml, MCP servers and skills are not loaded there. */
export function codexKeyHome(): string {
  return join(stateRoot(), 'codex-key-home');
}

/** `undefined` without a stored codex key: the caller then leaves `CODEX_HOME` as the user has it. */
export function prepareCodexKeyMode(): CodexKeyMode | undefined {
  const apiKey = active?.secretFor('codex');
  if (apiKey === undefined) return undefined;
  const codexHome = codexKeyHome();
  mkdirSync(codexHome, { recursive: true });
  return { codexHome, apiKey };
}

/** The key lives in that home's auth.json, so removing the key removes the home. */
export function removeCodexKeyHome(): void {
  rmSync(codexKeyHome(), { recursive: true, force: true });
}

/** Main only: the secret goes to a child's environment, never a log, an event or a payload. */
export function storedKeyFor(slot: KeySlot): { kind: KeySummary['kind']; secret: string; baseUrl?: string; model?: string } | undefined {
  const summary = active?.list().find((key) => key.slot === slot);
  const secret = summary === undefined ? undefined : active?.secretFor(slot);
  if (summary === undefined || secret === undefined) return undefined;
  return { kind: summary.kind, secret, ...(summary.baseUrl === undefined ? {} : { baseUrl: summary.baseUrl }), ...(summary.model === undefined ? {} : { model: summary.model }) };
}
