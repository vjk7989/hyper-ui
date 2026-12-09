import { delimiter, join } from 'node:path';
import { homedir } from 'node:os';
import type { DetectedAgent } from '@studio/events';
import { runCli } from '../env/cli.js';
import { pathExecutable } from '../env/executable.js';
import { isWindows } from '../env/platform.js';
import { type Env, userEnv } from '../env/shell-env.js';
import { CATALOG, type CatalogEntry } from './catalog.js';

const PROBE_MS = 5_000;

export interface DetectDeps {
  env: () => Promise<Env>;
  find: (bin: string, env: Env) => string | undefined;
  run: (bin: string, cwd: string, args: string[], options: { timeoutMs: number; env?: Env }) => Promise<{ ok: boolean; out: string; timedOut: boolean }>;
  home: () => string;
}

const defaults: DetectDeps = { env: userEnv, find: (bin, env) => pathExecutable(bin, env), run: runCli, home: homedir };

/** Windows npm installs global shims under %APPDATA%\npm, which a GUI-launched PATH often lacks. */
function withNpmDir(env: Env): Env {
  const appData = env['APPDATA'];
  if (!isWindows() || appData === undefined) return env;
  const npm = join(appData, 'npm');
  const key = env['Path'] !== undefined && env['PATH'] === undefined ? 'Path' : 'PATH';
  const dirs = (env[key] ?? '').split(delimiter);
  if (dirs.includes(npm)) return env;
  return { ...env, [key]: [...dirs.filter(Boolean), npm].join(delimiter) };
}

function versionOf(out: string): string | undefined {
  return /\d+\.\d+\.\d+[\w.+-]*/.exec(out)?.[0];
}

async function probe(entry: CatalogEntry, env: Env, deps: DetectDeps): Promise<DetectedAgent> {
  const base = { id: entry.id, harness: entry.harness };
  const found = deps.find(entry.bin, env);
  if (found === undefined) {
    const npx = entry.npxPackage === undefined ? undefined : deps.find('npx', env);
    return npx === undefined ? { ...base, status: 'missing' } : { ...base, status: 'npx', via: 'npx' };
  }
  const result = await deps.run(found, deps.home(), ['--version'], { timeoutMs: PROBE_MS, env: { PATH: env['PATH'] ?? env['Path'] ?? '' } });
  if (!result.ok || result.timedOut) return { ...base, status: 'broken', via: 'path' };
  const version = versionOf(result.out);
  return version === undefined ? { ...base, status: 'installed', via: 'path' } : { ...base, status: 'installed', via: 'path', version };
}

let cached: Promise<DetectedAgent[]> | undefined;

export function detectAgents(options: { refresh?: boolean } = {}, deps: DetectDeps = defaults): Promise<DetectedAgent[]> {
  if (cached !== undefined && options.refresh !== true) return cached;
  const run = deps.env().then((raw) => {
    const env = withNpmDir(raw);
    return Promise.all(CATALOG.map((entry) => probe(entry, env, deps)));
  });
  cached = run;
  run.catch(() => {
    if (cached === run) cached = undefined;
  });
  return run;
}

export function resetDetectCache(): void {
  cached = undefined;
}

export async function npxAvailable(deps: Pick<DetectDeps, 'env' | 'find'> = defaults): Promise<boolean> {
  return deps.find('npx', withNpmDir(await deps.env())) !== undefined;
}
