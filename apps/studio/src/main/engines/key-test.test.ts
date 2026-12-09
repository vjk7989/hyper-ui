import { describe, expect, it } from 'bun:test';

import { testKey, type KeyUnderTest } from './key-test.js';

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(respond: () => Response | Promise<Response>, calls: Call[] = []): typeof fetch {
  return (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return respond();
  }) as unknown as typeof fetch;
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });

describe('testKey', () => {
  const cases: [KeyUnderTest, string, Record<string, string>][] = [
    [{ kind: 'anthropic', secret: 'SECRET' }, 'https://api.anthropic.com/v1/models', { 'x-api-key': 'SECRET', 'anthropic-version': '2023-06-01' }],
    [{ kind: 'anthropic-compatible', secret: 'SECRET', baseUrl: 'https://proxy.example/' }, 'https://proxy.example/v1/models', { authorization: 'Bearer SECRET' }],
    [{ kind: 'openai', secret: 'SECRET' }, 'https://api.openai.com/v1/models', { authorization: 'Bearer SECRET' }],
    [{ kind: 'openai-compatible', secret: 'SECRET', baseUrl: 'https://llm.example/v1' }, 'https://llm.example/v1/models', { authorization: 'Bearer SECRET' }],
    [{ kind: 'gemini', secret: 'SECRET' }, 'https://generativelanguage.googleapis.com/v1beta/models', { 'x-goog-api-key': 'SECRET' }],
  ];

  for (const [key, url, headers] of cases) {
    it(`asks ${key.kind} with the key in headers only`, async () => {
      const calls: Call[] = [];
      const result = await testKey(key, fakeFetch(() => json({ data: [{ id: 'a' }, { id: 'b' }] }), calls));
      expect(calls).toHaveLength(1);
      expect(calls[0]!.url).toBe(url);
      expect(calls[0]!.url).not.toContain('SECRET');
      expect(calls[0]!.init.headers).toEqual(headers);
      expect(calls[0]!.init.redirect).toBe('manual');
      expect(result).toMatchObject({ outcome: 'ok', modelCount: 2 });
    });
  }

  it('counts Gemini models and matches the saved model without the models/ prefix', async () => {
    const body = { models: [{ name: 'models/gemini-x' }, { name: 'models/gemini-y' }] };
    expect(await testKey({ kind: 'gemini', secret: 's', model: 'gemini-y' }, fakeFetch(() => json(body)))).toMatchObject({ outcome: 'ok', modelCount: 2 });
  });

  it('reports 401 and 403 as auth', async () => {
    for (const status of [401, 403]) {
      expect((await testKey({ kind: 'openai', secret: 's' }, fakeFetch(() => json({}, status)))).outcome).toBe('auth');
    }
  });

  it('reports other statuses and redirects as error', async () => {
    expect((await testKey({ kind: 'openai', secret: 's' }, fakeFetch(() => json({}, 500)))).outcome).toBe('error');
    expect((await testKey({ kind: 'openai', secret: 's' }, fakeFetch(() => new Response(null, { status: 302 })))).outcome).toBe('error');
  });

  it('reports a network failure as unreachable and an abort as timeout', async () => {
    const refuse = fakeFetch(() => Promise.reject(new TypeError('connect ECONNREFUSED')));
    expect((await testKey({ kind: 'openai', secret: 's' }, refuse)).outcome).toBe('unreachable');
    const abort = fakeFetch(() => Promise.reject(new DOMException('x', 'TimeoutError')));
    expect((await testKey({ kind: 'openai', secret: 's' }, abort)).outcome).toBe('timeout');
  });

  it('reports a saved model that is not listed as model-not-found', async () => {
    const result = await testKey({ kind: 'openai', secret: 's', model: 'gone' }, fakeFetch(() => json({ data: [{ id: 'a' }] })));
    expect(result).toMatchObject({ outcome: 'model-not-found', modelCount: 1 });
  });

  it('reports an AbortError as timeout', async () => {
    const abort = fakeFetch(() => Promise.reject(new DOMException('x', 'AbortError')));
    expect((await testKey({ kind: 'openai', secret: 's' }, abort)).outcome).toBe('timeout');
  });

  it('counts an empty model list as zero, and a saved model as missing from it', async () => {
    expect(await testKey({ kind: 'openai', secret: 's' }, fakeFetch(() => json({ data: [] })))).toMatchObject({ outcome: 'ok', modelCount: 0 });
    expect(await testKey({ kind: 'openai', secret: 's', model: 'm' }, fakeFetch(() => json({ data: [] })))).toMatchObject({ outcome: 'model-not-found', modelCount: 0 });
  });

  it('trims every trailing slash off a compatible base URL', async () => {
    const calls: Call[] = [];
    await testKey({ kind: 'openai-compatible', secret: 'SECRET', baseUrl: 'https://llm.example/v1///' }, fakeFetch(() => json({ data: [] }), calls));
    expect(calls[0]!.url).toBe('https://llm.example/v1/models');
  });

  it('treats an unreadable 2xx body as ok without a count', async () => {
    const result = await testKey({ kind: 'openai', secret: 's' }, fakeFetch(() => new Response('not json', { status: 200 })));
    expect(result.outcome).toBe('ok');
    expect(result.modelCount).toBeUndefined();
  });

  it('never puts the secret in the result', async () => {
    const result = await testKey({ kind: 'openai', secret: 'SECRET' }, fakeFetch(() => json({}, 401)));
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });
});
