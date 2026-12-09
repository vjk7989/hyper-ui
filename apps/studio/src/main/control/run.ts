import { createContext, runInContext } from 'node:vm';
import type { Ui } from './ui.js';

const DEFAULT_TIMEOUT_MS = 30_000;
const LOG_LINES = 200;
const LOG_BYTES = 64 * 1024;
const LEVELS = ['log', 'info', 'warn', 'error', 'debug'] as const;

export type RunOutcome = { ok: true; result: unknown; logs: string[] } | { ok: false; error: string; logs: string[] };

function show(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    return String(value);
  }
}

function plain(value: unknown): unknown {
  if (value === undefined) return null;
  try {
    const json = JSON.stringify(value);
    return json === undefined ? String(value) : JSON.parse(json);
  } catch {
    return String(value);
  }
}

function messageOf(thrown: unknown): string {
  const message = typeof thrown === 'object' && thrown !== null ? (thrown as { message?: unknown }).message : undefined;
  return typeof message === 'string' ? message : String(thrown);
}

export async function runScript(code: string, ui: Readonly<Ui>, opts: { timeoutMs?: number } = {}): Promise<RunOutcome> {
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const logs: string[] = [];
  let bytes = 0;
  let truncated = false;
  const record = (args: unknown[]): void => {
    if (truncated) return;
    const line = args.map(show).join(' ');
    bytes += line.length;
    if (logs.length >= LOG_LINES || bytes > LOG_BYTES) {
      truncated = true;
      logs.push('…truncated');
      return;
    }
    logs.push(line);
  };
  const sandboxConsole = Object.fromEntries(LEVELS.map((level) => [level, (...args: unknown[]) => record(args)]));
  const context = createContext({ ui, console: sandboxConsole });
  const timedOut = `timed out after ${timeoutMs} ms`;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const pending = runInContext(`(async () => { ${code}\n})()`, context, { timeout: timeoutMs }) as Promise<unknown>;
    const expiry = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(timedOut)), timeoutMs);
    });
    const result = await Promise.race([pending, expiry]);
    return { ok: true, result: plain(result), logs };
  } catch (thrown) {
    const kind = typeof thrown === 'object' && thrown !== null ? (thrown as { code?: unknown }).code : undefined;
    return { ok: false, error: kind === 'ERR_SCRIPT_EXECUTION_TIMEOUT' ? timedOut : messageOf(thrown), logs };
  } finally {
    clearTimeout(timer);
  }
}
