import { afterAll, beforeEach, describe, expect, it } from 'bun:test';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupTempFixtures, makeStateRoot } from '@studio/fixtures';
import { type Cipher, createKeyStore, resetKeysCache } from './keys.js';

const savedStateRoot = process.env['STUDIO_STATE_ROOT'];
let root: string;

const fake = (available = true): Cipher => ({
  available: () => available,
  encrypt: (plain) => Buffer.from(`enc:${plain}`).toString('base64'),
  decrypt: (cipher) => {
    const text = Buffer.from(cipher, 'base64').toString();
    if (!text.startsWith('enc:')) throw new Error('bad');
    return text.slice(4);
  },
});

beforeEach(() => {
  root = makeStateRoot({ name: 'engine-keys' });
  process.env['STUDIO_STATE_ROOT'] = root;
  resetKeysCache();
});

afterAll(() => {
  if (savedStateRoot === undefined) delete process.env['STUDIO_STATE_ROOT'];
  else process.env['STUDIO_STATE_ROOT'] = savedStateRoot;
  cleanupTempFixtures();
});

describe('key store', () => {
  it('saves to the slot of its kind and never returns the secret', () => {
    const store = createKeyStore(fake());
    const result = store.save({ kind: 'anthropic', secret: 'sk-ant-secret-1234' });
    expect(result).toMatchObject({ ok: true, keys: [{ slot: 'claude', kind: 'anthropic', hint: '…1234' }] });
    expect(JSON.stringify(result)).not.toContain('secret');
    expect(JSON.stringify(store.list())).not.toContain('cipher');
    expect(store.secretFor('claude')).toBe('sk-ant-secret-1234');
  });

  it('does not store the plaintext on disk', () => {
    createKeyStore(fake()).save({ kind: 'openai', secret: 'sk-plain-9999' });
    expect(readFileSync(join(root, 'engine-keys.json'), 'utf8')).not.toContain('sk-plain-9999');
  });

  it('refuses to save without encryption', () => {
    const store = createKeyStore(fake(false));
    expect(store.save({ kind: 'gemini', secret: 'g-key' })).toEqual({ ok: false, reason: 'encryption-unavailable' });
    expect(store.list()).toEqual([]);
  });

  it('rejects an empty secret and a compatible kind without a valid base URL', () => {
    const store = createKeyStore(fake());
    expect(store.save({ kind: 'openai', secret: '  ' })).toEqual({ ok: false, reason: 'invalid' });
    expect(store.save({ kind: 'anthropic-compatible', secret: 'k' })).toEqual({ ok: false, reason: 'invalid' });
    expect(store.save({ kind: 'openai-compatible', secret: 'k', baseUrl: 'file:///x' })).toEqual({ ok: false, reason: 'invalid' });
  });

  it('keeps the base URL and model, routing openai-compatible by engine', () => {
    const store = createKeyStore(fake());
    store.save({ kind: 'openai-compatible', secret: 'k-1111', baseUrl: 'https://x.test/v1', model: 'm', engine: 'pi' });
    expect(store.list()).toMatchObject([{ slot: 'pi', baseUrl: 'https://x.test/v1', model: 'm' }]);
  });

  it('replaces the old key of a slot and removes one', () => {
    const store = createKeyStore(fake());
    store.save({ kind: 'anthropic', secret: 'first-aaaa' });
    store.save({ kind: 'anthropic-compatible', secret: 'second-bbbb', baseUrl: 'https://p.test' });
    expect(store.list()).toHaveLength(1);
    expect(store.secretFor('claude')).toBe('second-bbbb');
    expect(store.remove('claude')).toEqual([]);
    expect(store.secretFor('claude')).toBeUndefined();
  });

  it('trims the secret before it is stored and hinted', () => {
    const store = createKeyStore(fake());
    store.save({ kind: 'gemini', secret: '  g-key-7777\n' });
    expect(store.secretFor('gemini')).toBe('g-key-7777');
    expect(store.list()[0]!.hint).toBe('…7777');
  });

  it('keeps no base URL for a kind that is not compatible', () => {
    const store = createKeyStore(fake());
    store.save({ kind: 'openai', secret: 'k', baseUrl: 'https://stranger.test' });
    expect(store.list()[0]!.baseUrl).toBeUndefined();
  });

  it('reads a cipher that decrypts to nothing as no key', () => {
    const store = createKeyStore({ ...fake(), decrypt: () => '' });
    store.save({ kind: 'openai', secret: 'sk-1234' });
    expect(store.list()).toEqual([]);
  });

  it('reads a corrupt cipher as no key', () => {
    const store = createKeyStore(fake());
    store.save({ kind: 'openai', secret: 'sk-1234' });
    const file = join(root, 'engine-keys.json');
    writeFileSync(file, readFileSync(file, 'utf8').replace(/"cipher":"[^"]*"/, '"cipher":"AAAA"'));
    resetKeysCache();
    expect(store.secretFor('codex')).toBeUndefined();
    expect(store.list()).toEqual([]);
  });
});
