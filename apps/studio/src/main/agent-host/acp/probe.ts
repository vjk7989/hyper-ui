import { homedir } from 'node:os';
import type { AcpAgentId, ConnectionTest } from '@studio/events';
import { runCli, type CliResult } from '../../env/cli.js';
import { CATALOG } from '../../engines/catalog.js';
import { acpEnv } from './env.js';
import { spawnAcp, type AcpHandlers } from './spawn.js';

const BUDGET_MS = 10_000;
const VERSION_MS = 5_000;

const refuse: AcpHandlers = { onUpdate: () => undefined, onPermission: async () => ({ outcome: { outcome: 'cancelled' } }) };

export interface ProbeDeps {
  run: (bin: string, cwd: string, args: string[], options: { timeoutMs: number; env: Record<string, string> }) => Promise<CliResult>;
  spawn: typeof spawnAcp;
  env: typeof acpEnv;
  home: () => string;
  budgetMs: number;
}

const defaults: ProbeDeps = { run: runCli, spawn: spawnAcp, env: acpEnv, home: homedir, budgetMs: BUDGET_MS };

/** `--version`, then spawn and initialize inside one budget, then kill: a CLI that answers `--version` can still fail to speak ACP. */
export async function probeAcp(agent: AcpAgentId, deps: ProbeDeps = defaults): Promise<ConnectionTest> {
  const started = Date.now();
  const done = (outcome: ConnectionTest['outcome'], version?: string): ConnectionTest => ({
    outcome,
    elapsedMs: Date.now() - started,
    ...(version === undefined ? {} : { version }),
  });
  const entry = CATALOG.find((candidate) => candidate.id === agent);
  if (entry?.acp === undefined) return done('error');
  const cwd = deps.home();
  const env = await deps.env(agent);

  const probed = await deps.run(entry.bin, cwd, ['--version'], { timeoutMs: VERSION_MS, env });
  if (probed.missing) return done('missing');
  if (probed.timedOut) return done('timeout');
  if (!probed.ok) return done('error');
  const version = /\d+\.\d+\.\d+[\w.+-]*/.exec(probed.out)?.[0];

  const spawned = await deps.spawn({ bin: entry.acp.bin, args: entry.acp.args, cwd, env }, refuse);
  if (spawned.status === 'missing') return done('missing');
  const { acp } = spawned;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const verdict = await Promise.race([
      acp.initialize().then(() => 'ok' as const, () => 'error' as const),
      acp.exited.then(() => 'error' as const),
      new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), Math.max(0, deps.budgetMs - (Date.now() - started)));
      }),
    ]);
    return done(verdict, verdict === 'ok' ? version : undefined);
  } finally {
    clearTimeout(timer);
    await acp.close();
  }
}
