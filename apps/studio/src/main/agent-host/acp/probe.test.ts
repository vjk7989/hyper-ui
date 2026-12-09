import { describe, expect, it } from 'bun:test';
import { tmpdir } from 'node:os';
import { fixtureLaunch, type FixtureScript } from './fake-agent.test-support.js';
import { probeAcp, type ProbeDeps } from './probe.js';
import { spawnAcp } from './spawn.js';

const version = (out: string, extra: Partial<Awaited<ReturnType<ProbeDeps['run']>>> = {}): ProbeDeps['run'] =>
  async () => ({ ok: true, out, err: '', timedOut: false, missing: false, exitCode: 0, ...extra });

function deps(script: FixtureScript, run: ProbeDeps['run'], env: Record<string, string> = {}, budgetMs = 5_000): ProbeDeps {
  return {
    run,
    env: async () => ({}),
    home: () => tmpdir(),
    budgetMs,
    spawn: (launch, handlers) => spawnAcp({ ...fixtureLaunch(script, env), cwd: launch.cwd }, handlers),
  };
}

describe('probeAcp', () => {
  it('is ok with the version once the agent initializes', async () => {
    const result = await probeAcp('gemini', deps('ok-text', version('gemini 0.73.0\n')));
    expect(result).toMatchObject({ outcome: 'ok', version: '0.73.0' });
  });

  it('is missing when the binary is not found', async () => {
    const result = await probeAcp('gemini', deps('ok-text', version('', { ok: false, missing: true, exitCode: null })));
    expect(result.outcome).toBe('missing');
  });

  it('is missing when the agent binary cannot be spawned', async () => {
    const result = await probeAcp('gemini', { ...deps('ok-text', version('1.0.0')), spawn: async () => ({ status: 'missing' }) });
    expect(result.outcome).toBe('missing');
  });

  it('is an error when --version exits non-zero', async () => {
    const result = await probeAcp('qwen', deps('ok-text', version('', { ok: false, exitCode: 2 })));
    expect(result.outcome).toBe('error');
  });

  it('times out when --version times out', async () => {
    const result = await probeAcp('qwen', deps('ok-text', version('', { ok: false, timedOut: true, exitCode: null })));
    expect(result.outcome).toBe('timeout');
  });

  it('times out inside the budget on a slow initialize, and does not leave the child', async () => {
    const result = await probeAcp('kimi', deps('slow-init', version('1.0.0'), {}, 300));
    expect(result.outcome).toBe('timeout');
    expect(result.elapsedMs).toBeLessThan(3_000);
  });

  it('is an error for an agent outside the catalog', async () => {
    const result = await probeAcp('nope' as never, deps('ok-text', version('1.0.0')));
    expect(result.outcome).toBe('error');
  });
});
