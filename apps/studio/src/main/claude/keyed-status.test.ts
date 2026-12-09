import { CLAUDE_API_KEY_PLAN, CLAUDE_CUSTOM_ENDPOINT_PLAN, type KeySummary } from '@studio/events';
import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { useKeyStore } from '../engines/key-env.js';
import type { Env } from '../env/shell-env.js';
import { markAgentSetupCompleted, resetSetupCompletionCacheForTesting } from '../telemetry/setup-completion.js';
import { ClaudeHost } from './index.js';

let stateRoot: string;
const originalStateRoot = process.env['STUDIO_STATE_ROOT'];

beforeEach(() => {
  stateRoot = mkdtempSync(join(tmpdir(), 'studio-claude-keyed-'));
  process.env['STUDIO_STATE_ROOT'] = stateRoot;
  resetSetupCompletionCacheForTesting();
  markAgentSetupCompleted('claude');
});

afterEach(() => {
  useKeyStore({ list: () => [], secretFor: () => undefined });
  resetSetupCompletionCacheForTesting();
  if (originalStateRoot === undefined) delete process.env['STUDIO_STATE_ROOT'];
  else process.env['STUDIO_STATE_ROOT'] = originalStateRoot;
  rmSync(stateRoot, { recursive: true, force: true });
});

function keyed(summary: Partial<KeySummary> | undefined): void {
  useKeyStore({
    list: () => (summary === undefined ? [] : [{ slot: 'claude', kind: 'anthropic', hint: '…t', addedAt: 1, ...summary }]),
    secretFor: () => 'sekret',
  });
}

async function detect(): Promise<{ host: ClaudeHost; env: Env | undefined }> {
  let seen: Env | undefined;
  const host = new ClaudeHost({
    browsers: () => [],
    emit: () => undefined,
    bin: () => '/bin/claude',
    env: async () => ({ PATH: '/usr/bin' }),
    runStatus: async (_bin, _args, options) => {
      seen = options.env;
      return { ok: false, out: JSON.stringify({ loggedIn: false }), err: '', timedOut: false, missing: false, exitCode: 1 };
    },
    runTurn: async () => ({ outcome: 'cancelled' }),
  });
  await host.detect({ fresh: true });
  return { host, env: seen };
}

describe('Claude status with a stored key', () => {
  it('stays signed out without a key', async () => {
    keyed(undefined);
    expect((await detect()).host.current().status).toBe('signed-out');
  });

  it('reads signed-in on the API-key plan when the CLI reports signed-out', async () => {
    keyed({ kind: 'anthropic' });
    const { host, env } = await detect();
    expect(host.current()).toMatchObject({ status: 'signed-in', plan: CLAUDE_API_KEY_PLAN });
    expect(env).toMatchObject({ ANTHROPIC_API_KEY: 'sekret' });
  });

  it('reads the custom-endpoint plan for a compatible key and sets the pair together', async () => {
    keyed({ kind: 'anthropic-compatible', baseUrl: 'https://proxy.test' });
    const { host, env } = await detect();
    expect(host.current()).toMatchObject({ status: 'signed-in', plan: CLAUDE_CUSTOM_ENDPOINT_PLAN });
    expect(env).toMatchObject({ ANTHROPIC_BASE_URL: 'https://proxy.test', ANTHROPIC_AUTH_TOKEN: 'sekret' });
    expect(env?.['ANTHROPIC_API_KEY']).toBeUndefined();
  });
});
