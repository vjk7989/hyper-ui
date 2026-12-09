import { beforeEach, describe, expect, it } from 'bun:test';
import { CATALOG } from './catalog.js';
import { type DetectDeps, detectAgents, resetDetectCache } from './detect.js';

function deps(over: { present?: string[]; run?: DetectDeps['run'] } = {}): DetectDeps & { probed: string[] } {
  const present = new Set(over.present ?? []);
  const probed: string[] = [];
  return {
    probed,
    env: async () => ({ PATH: '/bin' }),
    find: (bin) => (present.has(bin) ? `/bin/${bin}` : undefined),
    run: over.run ?? (async (bin) => {
      probed.push(bin);
      return { ok: true, out: 'tool v1.2.3\n', timedOut: false };
    }),
    home: () => '/home',
  };
}

beforeEach(resetDetectCache);

const byId = (list: Awaited<ReturnType<typeof detectAgents>>, id: string) => list.find((agent) => agent.id === id)!;

describe('detectAgents', () => {
  it('reports every catalog entry with its harness', async () => {
    const list = await detectAgents({}, deps());
    expect(list.map((agent) => agent.id)).toEqual(CATALOG.map((entry) => entry.id));
    expect(byId(list, 'claude').harness).toBe('claude');
    expect(byId(list, 'gemini').harness).toBe('acp');
  });

  it('marks an installed binary with its parsed version', async () => {
    const list = await detectAgents({}, deps({ present: ['gemini'] }));
    expect(byId(list, 'gemini')).toEqual({ id: 'gemini', harness: 'acp', status: 'installed', via: 'path', version: '1.2.3' });
  });

  it('falls back to npx only for an entry with an npx package', async () => {
    const list = await detectAgents({}, deps({ present: ['npx'] }));
    expect(byId(list, 'gemini')).toMatchObject({ status: 'npx', via: 'npx' });
    expect(byId(list, 'kimi').status).toBe('missing');
    expect(byId(list, 'pi').status).toBe('missing');
    expect(byId(list, 'claude').status).toBe('missing');
  });

  it('is missing without a binary or npx', async () => {
    expect(byId(await detectAgents({}, deps()), 'gemini')).toEqual({ id: 'gemini', harness: 'acp', status: 'missing' });
  });

  it('marks a timeout or non-zero exit broken', async () => {
    const timedOut = await detectAgents({}, deps({ present: ['gemini'], run: async () => ({ ok: false, out: '', timedOut: true }) }));
    expect(byId(timedOut, 'gemini').status).toBe('broken');
    const failed = await detectAgents({ refresh: true }, deps({ present: ['qwen'], run: async () => ({ ok: false, out: '', timedOut: false }) }));
    expect(byId(failed, 'qwen').status).toBe('broken');
  });

  it('marks an installed binary without a version when the output has none', async () => {
    const list = await detectAgents({}, deps({ present: ['gemini'], run: async () => ({ ok: true, out: 'gemini cli\n', timedOut: false }) }));
    expect(byId(list, 'gemini')).toEqual({ id: 'gemini', harness: 'acp', status: 'installed', via: 'path' });
  });

  it('gives the version probe only PATH from the user environment', async () => {
    const seen: Array<Record<string, string> | undefined> = [];
    const d = deps({ present: ['gemini'], run: async (_bin, _cwd, _args, options) => {
      seen.push(options.env as Record<string, string> | undefined);
      return { ok: true, out: '1.0.0', timedOut: false };
    } });
    await detectAgents({}, { ...d, env: async () => ({ PATH: '/bin', GEMINI_API_KEY: 'SECRET' }) });
    expect(seen).toEqual([{ PATH: '/bin' }]);
  });

  it('does not cache a detection whose environment failed', async () => {
    const d = deps({ present: ['gemini'] });
    await detectAgents({}, { ...d, env: () => Promise.reject(new Error('no shell')) }).catch(() => undefined);
    await detectAgents({}, d);
    expect(d.probed).toHaveLength(1);
  });

  it('caches for the launch and re-probes on refresh', async () => {
    const d = deps({ present: ['gemini'] });
    await detectAgents({}, d);
    await detectAgents({}, d);
    expect(d.probed).toHaveLength(1);
    await detectAgents({ refresh: true }, d);
    expect(d.probed).toHaveLength(2);
  });
});
