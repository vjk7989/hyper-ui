import { afterAll, beforeEach, describe, expect, it, mock, spyOn } from 'bun:test';
import { existsSync, mkdirSync } from 'node:fs';
import { cleanupTempFixtures, makeStateRoot } from '@studio/fixtures';
import { IPC_INVOKE } from '@studio/events';

type Handler = (event: unknown, request?: unknown) => unknown;
const handlers = new Map<string, Handler>();
const captured: Array<{ event: string; properties: unknown }> = [];
const logged: unknown[] = [];

const realTelemetry = { ...(await import('../telemetry/index.js')) };
const realLog = { ...(await import('../log/index.js')) };
const realBridge = { ...(await import('../ipc/bridge.js')) };
const realCapture = realTelemetry.capture as (...args: unknown[]) => boolean;
const realLogFn = realLog.log;
mock.module('../ipc/bridge.js', () => ({ ...realBridge, handle: (channel: string, handler: Handler) => {
    handlers.set(channel, handler);
    try {
      (realBridge.handle as (...args: unknown[]) => void)(channel, handler);
    } catch {
      // No ipcMain under plain Bun.
    }
  } }));
mock.module('../telemetry/index.js', () => ({ ...realTelemetry, capture: (event: string, properties: unknown, workspace?: string) => {
    captured.push({ event, properties });
    return realCapture(event, properties, workspace);
  } }));
const record = (...args: unknown[]) => void logged.push(args);
mock.module('../log/index.js', () => ({
  ...realLog,
  log: (subsystem: string) => {
    const real = realLogFn(subsystem);
    return {
      ...real,
      info: (...args: Parameters<typeof real.info>) => { record(...args); real.info(...args); },
      warn: (...args: Parameters<typeof real.warn>) => { record(...args); real.warn(...args); },
      error: (...args: Parameters<typeof real.error>) => { record(...args); real.error(...args); },
    };
  },
}));

const { resetKeysCache } = await import('./keys.js');
const { registerEngines } = await import('./index.js');
const { codexKeyHome } = await import('./key-env.js');

const savedStateRoot = process.env['STUDIO_STATE_ROOT'];
const cipher = {
  available: () => true,
  encrypt: (plain: string) => Buffer.from(`enc:${plain}`).toString('base64'),
  decrypt: (c: string) => Buffer.from(c, 'base64').toString().slice(4),
};
const call = (channel: string, request?: unknown) => handlers.get(channel)!({}, request);

beforeEach(() => {
  process.env['STUDIO_STATE_ROOT'] = makeStateRoot({ name: 'engine-keys' });
  resetKeysCache();
  handlers.clear();
  captured.length = 0;
  logged.length = 0;
  registerEngines(cipher);
});

afterAll(() => {
  if (savedStateRoot === undefined) delete process.env['STUDIO_STATE_ROOT'];
  else process.env['STUDIO_STATE_ROOT'] = savedStateRoot;
  cleanupTempFixtures();
});

const SECRET = 'sk-super-secret-5678';

describe('keys handlers', () => {
  it('rejects malformed save requests without touching the store or telemetry', () => {
    for (const bad of [undefined, null, 'x', {}, { kind: 'nope', secret: SECRET }, { kind: 'openai' }, { kind: 'openai', secret: 5 }]) {
      expect(call(IPC_INVOKE.keysSave, bad)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(call(IPC_INVOKE.keysList)).toEqual([]);
    expect(captured).toEqual([]);
  });

  it('saves, lists, and reports only enums in telemetry', () => {
    const result = call(IPC_INVOKE.keysSave, { kind: 'openai-compatible', secret: SECRET, baseUrl: 'https://x.test/v1', model: 'm', engine: 'pi' });
    expect(result).toMatchObject({ ok: true, keys: [{ slot: 'pi', hint: '…5678' }] });
    expect(captured).toEqual([{ event: 'api_key_saved', properties: { key_kind: 'openai-compatible', slot: 'pi' } }]);
    expect(JSON.stringify([result, captured, logged])).not.toContain(SECRET);
  });

  it('lists keys without the secret or its cipher', () => {
    call(IPC_INVOKE.keysSave, { kind: 'gemini', secret: SECRET });
    const listed = JSON.stringify(call(IPC_INVOKE.keysList));
    expect(listed).not.toContain(SECRET);
    expect(listed).not.toContain('cipher');
  });

  it('logs only the reason for a refused save', () => {
    call(IPC_INVOKE.keysSave, { kind: 'anthropic-compatible', secret: SECRET });
    expect(JSON.stringify(logged)).not.toContain(SECRET);
    expect(captured).toEqual([]);
  });

  it('ignores an engine that is not opencode or pi', () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai-compatible', secret: SECRET, baseUrl: 'https://x.test', engine: 'evil' });
    expect(captured).toEqual([{ event: 'api_key_saved', properties: { key_kind: 'openai-compatible', slot: 'opencode' } }]);
  });

  it('removes a stored key once, fires api_key_removed only when one existed, and ignores bad slots', () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai', secret: SECRET });
    captured.length = 0;
    expect(call(IPC_INVOKE.keysRemove, { slot: 'bogus' })).toHaveLength(1);
    expect(call(IPC_INVOKE.keysRemove, null)).toHaveLength(1);
    expect(captured).toEqual([]);
    expect(call(IPC_INVOKE.keysRemove, { slot: 'codex' })).toEqual([]);
    call(IPC_INVOKE.keysRemove, { slot: 'codex' });
    expect(captured).toEqual([{ event: 'api_key_removed', properties: { slot: 'codex' } }]);
  });
});

describe('codex key removal', () => {
  it('deletes the private codex home with the codex key, and leaves it when another slot is removed', () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai', secret: SECRET });
    call(IPC_INVOKE.keysSave, { kind: 'gemini', secret: SECRET });
    mkdirSync(codexKeyHome(), { recursive: true });
    call(IPC_INVOKE.keysRemove, { slot: 'gemini' });
    expect(existsSync(codexKeyHome())).toBe(true);
    call(IPC_INVOKE.keysRemove, { slot: 'codex' });
    expect(existsSync(codexKeyHome())).toBe(false);
  });
});

describe('connection tests', () => {
  it('answers missing for a slot with no key, without telemetry', async () => {
    expect(await call(IPC_INVOKE.keysTest, { slot: 'claude' })).toEqual({ outcome: 'missing', elapsedMs: 0 });
    expect(await call(IPC_INVOKE.keysTest, null)).toEqual({ outcome: 'missing', elapsedMs: 0 });
    expect(captured).toEqual([]);
  });

  it('tests a stored key with the secret in a header only and reports enums', async () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai', secret: SECRET });
    captured.length = 0;
    const seen: Array<{ url: string; init: RequestInit }> = [];
    const spy = spyOn(globalThis, 'fetch').mockImplementation((async (url: string, init: RequestInit) => {
      seen.push({ url, init });
      return new Response(JSON.stringify({ data: [{ id: 'a' }] }), { status: 200 });
    }) as never);
    try {
      const result = await call(IPC_INVOKE.keysTest, { slot: 'codex' });
      expect(result).toMatchObject({ outcome: 'ok', modelCount: 1 });
    } finally {
      spy.mockRestore();
    }
    expect(seen[0]!.url).not.toContain(SECRET);
    expect(captured).toEqual([{ event: 'connection_tested', properties: { target: 'key', agent: null, key_kind: 'openai', outcome: 'ok', elapsed_ms: expect.any(Number) } }]);
    expect(JSON.stringify([captured, logged])).not.toContain(SECRET);
  });

  it('answers a refused key test without the secret, even when the server echoes it', async () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai', secret: SECRET });
    const spy = spyOn(globalThis, 'fetch').mockImplementation((async () => new Response(JSON.stringify({ error: SECRET }), { status: 401 })) as never);
    let result: unknown;
    try {
      result = await call(IPC_INVOKE.keysTest, { slot: 'codex' });
    } finally {
      spy.mockRestore();
    }
    expect(result).toMatchObject({ outcome: 'auth' });
    expect(JSON.stringify([result, captured, logged])).not.toContain(SECRET);
  });

  it('answers an unreachable key test without the secret, even when the error names it', async () => {
    call(IPC_INVOKE.keysSave, { kind: 'openai', secret: SECRET });
    const spy = spyOn(globalThis, 'fetch').mockImplementation((async () => {
      throw new TypeError(`fetch failed for ${SECRET}`);
    }) as never);
    let result: unknown;
    try {
      result = await call(IPC_INVOKE.keysTest, { slot: 'codex' });
    } finally {
      spy.mockRestore();
    }
    expect(result).toMatchObject({ outcome: 'unreachable' });
    expect(JSON.stringify([result, captured, logged])).not.toContain(SECRET);
  });

  it('rejects an unknown engine without probing', async () => {
    expect(await call(IPC_INVOKE.enginesTest, { agent: 'bogus' })).toEqual({ outcome: 'error', elapsedMs: 0 });
    expect(await call(IPC_INVOKE.enginesTest, undefined)).toEqual({ outcome: 'error', elapsedMs: 0 });
    expect(captured).toEqual([]);
  });
});
