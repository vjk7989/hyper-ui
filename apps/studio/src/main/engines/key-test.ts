import type { ConnectionTest, KeyKind } from '@studio/events';

export interface KeyUnderTest {
  kind: KeyKind;
  secret: string;
  baseUrl?: string;
  model?: string;
}

const TIMEOUT_MS = 10_000;

function endpoint(key: KeyUnderTest): { url: string; headers: Record<string, string> } {
  const base = (key.baseUrl ?? '').replace(/\/+$/, '');
  switch (key.kind) {
    case 'anthropic':
      return { url: 'https://api.anthropic.com/v1/models', headers: { 'x-api-key': key.secret, 'anthropic-version': '2023-06-01' } };
    case 'anthropic-compatible':
      return { url: `${base}/v1/models`, headers: { authorization: `Bearer ${key.secret}` } };
    case 'openai':
      return { url: 'https://api.openai.com/v1/models', headers: { authorization: `Bearer ${key.secret}` } };
    case 'openai-compatible':
      return { url: `${base}/models`, headers: { authorization: `Bearer ${key.secret}` } };
    case 'gemini':
      return { url: 'https://generativelanguage.googleapis.com/v1beta/models', headers: { 'x-goog-api-key': key.secret } };
  }
}

function modelIds(body: unknown): string[] | undefined {
  if (typeof body !== 'object' || body === null) return undefined;
  const { data, models } = body as { data?: unknown; models?: unknown };
  const rows = Array.isArray(data) ? data : Array.isArray(models) ? models : undefined;
  if (rows === undefined) return undefined;
  return rows.flatMap((row: unknown) => {
    const { id, name } = (row ?? {}) as { id?: unknown; name?: unknown };
    const value = typeof id === 'string' ? id : typeof name === 'string' ? name.replace(/^models\//, '') : undefined;
    return value === undefined ? [] : [value];
  });
}

/** `redirect: 'manual'`: a followed redirect would carry the key header to another host. */
export async function testKey(key: KeyUnderTest, fetchImpl: typeof fetch = fetch): Promise<ConnectionTest> {
  const started = Date.now();
  const done = (outcome: ConnectionTest['outcome'], modelCount?: number): ConnectionTest => ({
    outcome,
    elapsedMs: Date.now() - started,
    ...(modelCount === undefined ? {} : { modelCount }),
  });
  const { url, headers } = endpoint(key);
  let response: Response;
  try {
    response = await fetchImpl(url, { method: 'GET', headers, redirect: 'manual', signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (error) {
    const name = (error as { name?: string }).name;
    return done(name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'unreachable');
  }
  if (response.status === 401 || response.status === 403) return done('auth');
  if (!response.ok) return done('error');
  const ids = modelIds(await response.json().catch(() => undefined));
  if (ids === undefined) return done('ok');
  if (key.model !== undefined && !ids.includes(key.model)) return done('model-not-found', ids.length);
  return done('ok', ids.length);
}
