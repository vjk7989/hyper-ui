import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupTempFixtures, makeStateRoot } from '@studio/fixtures';
import { ACP_AGENT_IDS, type KeySlot, type KeySummary } from '@studio/events';
import { peekLinesForTesting, recordLinesForTesting, resetLogForTesting } from '../log/index.js';
import { claudeKeyedEnv, codexKeyHome, engineSelection, prepareCodexKeyMode, removeCodexKeyHome, storedClaudeKey, storedKeyFor, useKeyStore } from './key-env.js';

function store(summary: Partial<KeySummary> | undefined, secret: string | null = 'sekret') {
  useKeyStore({
    list: () => (summary === undefined ? [] : [{ slot: 'claude', kind: 'anthropic', hint: '…t', addedAt: 1, ...summary }]),
    secretFor: (slot: KeySlot) => (slot === 'claude' && secret !== null ? secret : undefined),
  });
}

const base = { PATH: '/bin', ANTHROPIC_BASE_URL: 'https://old.test', ANTHROPIC_AUTH_TOKEN: 'old' };

describe('claudeKeyedEnv', () => {
  it('leaves the environment alone without a key', () => {
    store(undefined);
    expect(claudeKeyedEnv(base)).toBe(base);
    expect(storedClaudeKey()).toBeUndefined();
  });

  it('sets only ANTHROPIC_API_KEY for an anthropic key and drops inherited endpoint vars', () => {
    store({ kind: 'anthropic' });
    expect(claudeKeyedEnv(base)).toEqual({ PATH: '/bin', ANTHROPIC_API_KEY: 'sekret' });
  });

  it('sets the base URL and the token together for a compatible key', () => {
    store({ kind: 'anthropic-compatible', baseUrl: 'https://proxy.test' });
    expect(claudeKeyedEnv({ PATH: '/bin', ANTHROPIC_API_KEY: 'x' })).toEqual({
      PATH: '/bin',
      ANTHROPIC_BASE_URL: 'https://proxy.test',
      ANTHROPIC_AUTH_TOKEN: 'sekret',
    });
  });

  it('drops an inherited lone base URL when an anthropic key is stored', () => {
    store({ kind: 'anthropic' });
    expect(claudeKeyedEnv({ PATH: '/bin', ANTHROPIC_BASE_URL: 'https://stranger.test' })).toEqual({ PATH: '/bin', ANTHROPIC_API_KEY: 'sekret' });
  });

  it('replaces an inherited lone token with the stored pair for a compatible key', () => {
    store({ kind: 'anthropic-compatible', baseUrl: 'https://proxy.test' });
    expect(claudeKeyedEnv({ PATH: '/bin', ANTHROPIC_AUTH_TOKEN: 'inherited' })).toEqual({
      PATH: '/bin',
      ANTHROPIC_BASE_URL: 'https://proxy.test',
      ANTHROPIC_AUTH_TOKEN: 'sekret',
    });
  });

  it('sets neither when the base URL or the secret is missing', () => {
    store({ kind: 'anthropic-compatible' });
    expect(claudeKeyedEnv(base)).toBe(base);
    store({ kind: 'anthropic-compatible', baseUrl: 'https://proxy.test' }, null);
    expect(claudeKeyedEnv(base)).toBe(base);
  });
});

describe('engineSelection', () => {
  it('reports subscription for a native harness and cli for an ACP agent', () => {
    store(undefined);
    expect(engineSelection('claude', undefined, 'onboarding')).toEqual({ harness: 'claude', agent: null, source: 'onboarding', via: 'subscription' });
    expect(engineSelection('acp', 'gemini')).toEqual({ harness: 'acp', agent: 'gemini', source: 'settings', via: 'cli' });
  });

  it('reports api_key when the slot holds a key, and never carries an agent for a native harness', () => {
    store({ kind: 'anthropic' });
    expect(engineSelection('claude', 'gemini', 'composer')).toEqual({ harness: 'claude', agent: null, source: 'composer', via: 'api_key' });
    useKeyStore({ list: () => [{ slot: 'pi', kind: 'openai', hint: '…', addedAt: 1 }], secretFor: () => 's' });
    expect(engineSelection('acp', 'pi')).toMatchObject({ agent: 'pi', via: 'api_key' });
    expect(engineSelection('acp', 'gemini')).toMatchObject({ via: 'cli' });
  });
});

describe('codex key mode', () => {
  const saved = process.env['STUDIO_STATE_ROOT'];
  let root: string;
  beforeEach(() => {
    root = makeStateRoot({ name: 'codex-key-home' });
    process.env['STUDIO_STATE_ROOT'] = root;
  });
  afterAll(() => {
    if (saved === undefined) delete process.env['STUDIO_STATE_ROOT'];
    else process.env['STUDIO_STATE_ROOT'] = saved;
    cleanupTempFixtures();
  });
  const withCodex = (secret: string | undefined) =>
    useKeyStore({ list: () => [], secretFor: (slot: KeySlot) => (slot === 'codex' ? secret : undefined) });

  it('selects nothing and creates nothing without a stored codex key', () => {
    withCodex(undefined);
    expect(prepareCodexKeyMode()).toBeUndefined();
    expect(existsSync(codexKeyHome())).toBe(false);
  });

  it('selects a private home under the state root, created, with the key', () => {
    withCodex('sk-codex');
    expect(prepareCodexKeyMode()).toEqual({ codexHome: join(root, 'codex-key-home'), apiKey: 'sk-codex' });
    expect(existsSync(join(root, 'codex-key-home'))).toBe(true);
  });

  it('removing the key deletes the home and its contents', () => {
    withCodex('sk-codex');
    prepareCodexKeyMode();
    writeFileSync(join(codexKeyHome(), 'auth.json'), '{}');
    removeCodexKeyHome();
    expect(existsSync(codexKeyHome())).toBe(false);
    expect(() => removeCodexKeyHome()).not.toThrow();
    mkdirSync(root, { recursive: true });
  });
});

describe('storedKeyFor', () => {
  it('returns the kind, secret and endpoint for the slot, and nothing for another slot or a lost secret', () => {
    useKeyStore({
      list: () => [{ slot: 'opencode', kind: 'openai-compatible', hint: '…t', baseUrl: 'https://llm.test/v1', model: 'm', addedAt: 1 }],
      secretFor: (slot: KeySlot) => (slot === 'opencode' ? 'sekret' : undefined),
    });
    expect(storedKeyFor('opencode')).toEqual({ kind: 'openai-compatible', secret: 'sekret', baseUrl: 'https://llm.test/v1', model: 'm' });
    expect(storedKeyFor('gemini')).toBeUndefined();
    useKeyStore({ list: () => [{ slot: 'opencode', kind: 'openai-compatible', hint: '…t', addedAt: 1 }], secretFor: () => undefined });
    expect(storedKeyFor('opencode')).toBeUndefined();
  });

  it('returns nothing from an empty store', () => {
    useKeyStore({ list: () => [], secretFor: () => 'stray' });
    expect(storedKeyFor('gemini')).toBeUndefined();
    expect(storedKeyFor('claude')).toBeUndefined();
  });

  it('carries no baseUrl or model keys when the summary has none', () => {
    useKeyStore({ list: () => [{ slot: 'gemini', kind: 'gemini', hint: '…t', addedAt: 1 }], secretFor: (slot: KeySlot) => (slot === 'gemini' ? 'g-sekret' : undefined) });
    const key = storedKeyFor('gemini');
    expect(key).toEqual({ kind: 'gemini', secret: 'g-sekret' });
    expect(Object.keys(key!).sort()).toEqual(['kind', 'secret']);
  });

  it('gives a gemini key to no other agent slot', () => {
    useKeyStore({ list: () => [{ slot: 'gemini', kind: 'gemini', hint: '…t', addedAt: 1 }], secretFor: (slot: KeySlot) => (slot === 'gemini' ? 'g-sekret' : undefined) });
    expect(storedKeyFor('opencode')).toBeUndefined();
    expect(storedKeyFor('pi')).toBeUndefined();
    expect(storedKeyFor('kimi')).toBeUndefined();
    expect(storedKeyFor('gemini')?.secret).toBe('g-sekret');
  });

  it('asks for no other slot\'s secret', () => {
    const asked: KeySlot[] = [];
    useKeyStore({
      list: () => [{ slot: 'gemini', kind: 'gemini', hint: '…t', addedAt: 1 }],
      secretFor: (slot: KeySlot) => (asked.push(slot), 'sekret'),
    });
    storedKeyFor('opencode');
    storedKeyFor('gemini');
    expect(asked).toEqual(['gemini']);
  });

  it('never logs, whether the key is found, missing or unreadable', () => {
    recordLinesForTesting();
    try {
      useKeyStore({ list: () => [{ slot: 'opencode', kind: 'openai-compatible', hint: '…t', baseUrl: 'https://llm.test/v1', model: 'm', addedAt: 1 }], secretFor: () => 'sk-never-logged' });
      storedKeyFor('opencode');
      storedKeyFor('gemini');
      useKeyStore({ list: () => [{ slot: 'opencode', kind: 'openai-compatible', hint: '…t', addedAt: 1 }], secretFor: () => undefined });
      storedKeyFor('opencode');
      expect(peekLinesForTesting()).toEqual([]);
    } finally {
      resetLogForTesting();
    }
  });
});

describe('engine_selected payload', () => {
  const VIA = ['api_key', 'cli', 'subscription'];
  const SOURCES = ['onboarding', 'settings', 'composer'];
  const HARNESSES = ['claude', 'codex', 'acp'];
  const AGENTS: (string | null)[] = [null, ...ACP_AGENT_IDS];

  it('carries only harness, agent, source and via, each an enum, with a stored key and endpoint', () => {
    useKeyStore({
      list: () => [
        { slot: 'claude', kind: 'anthropic-compatible', hint: '…t', baseUrl: 'https://proxy.test/secret-path', addedAt: 1 },
        { slot: 'opencode', kind: 'openai-compatible', hint: '…t', baseUrl: 'https://llm.test/v1', model: 'my-model', addedAt: 1 },
      ],
      secretFor: () => 'sk-payload-secret',
    });
    const payloads = [
      engineSelection('claude', undefined, 'composer'),
      engineSelection('codex', undefined, 'composer'),
      engineSelection('acp', 'opencode', 'composer'),
      engineSelection('acp', 'gemini', 'composer'),
      engineSelection('acp', undefined, 'composer'),
    ];
    for (const payload of payloads) {
      expect(Object.keys(payload).sort()).toEqual(['agent', 'harness', 'source', 'via']);
      expect(HARNESSES).toContain(payload.harness);
      expect(AGENTS).toContain(payload.agent);
      expect(SOURCES).toContain(payload.source);
      expect(VIA).toContain(payload.via);
      const text = JSON.stringify(payload);
      for (const leak of ['sk-payload-secret', 'proxy.test', 'llm.test', 'my-model', '/', '\\']) expect(text).not.toContain(leak);
    }
    expect(payloads[4]).toEqual({ harness: 'acp', agent: null, source: 'composer', via: 'cli' });
  });
});
