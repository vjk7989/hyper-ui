import type { AcpAgentId, KeyKind, KeySummary } from '@studio/events';
import { win32 } from 'node:path';

import { scrubStudioSession } from '../../claude/env.js';
import { hostPlatform, isWindows } from '../../env/platform.js';
import { userEnv, type Env } from '../../env/shell-env.js';

export type AcpKey = Pick<KeySummary, 'kind' | 'baseUrl' | 'model'> & { secret: string };

const KEY_VARS: Partial<Record<KeyKind, string>> = {
  gemini: 'GEMINI_API_KEY',
  openai: 'OPENAI_API_KEY',
  anthropic: 'ANTHROPIC_API_KEY',
};

const ACCEPTS: Partial<Record<AcpAgentId, readonly KeyKind[]>> = {
  gemini: ['gemini'],
  pi: ['openai', 'anthropic', 'gemini'],
  opencode: ['openai-compatible'],
};

const OPENCODE_KEY_VAR = 'HYPERUI_OPENAI_COMPAT_KEY';

function opencodeConfig(key: AcpKey): string {
  const model = key.model;
  return JSON.stringify({
    provider: {
      hyperui: {
        npm: '@ai-sdk/openai-compatible',
        name: 'Hyper UI',
        options: { baseURL: key.baseUrl, apiKey: `{env:${OPENCODE_KEY_VAR}}` },
        ...(model === undefined ? {} : { models: { [model]: { name: model } } }),
      },
    },
    ...(model === undefined ? {} : { model: `hyperui/${model}` }),
  });
}

function withNpmShims(env: Env): Env {
  const appData = env['APPDATA'];
  const pathKey = Object.keys(env).find((name) => name.toUpperCase() === 'PATH') ?? 'PATH';
  if (appData === undefined) return env;
  const shims = win32.join(appData, 'npm');
  const entries = (env[pathKey] ?? '').split(';');
  if (entries.some((entry) => entry.replace(/[/\\]+$/, '').toLowerCase() === shims.toLowerCase())) return env;
  return { ...env, [pathKey]: [...entries.filter(Boolean), shims].join(';') };
}

/** The secret goes in env only: an argument shows in the process list, and a `.cmd` launcher refuses `"` and `%`. */
export function buildAcpEnv(base: Env, agent: AcpAgentId, key?: AcpKey, platform: NodeJS.Platform = hostPlatform()): Env {
  let env = scrubStudioSession(base);
  if (isWindows(platform)) env = withNpmShims(env);
  if (key === undefined || ACCEPTS[agent]?.includes(key.kind) !== true) return env;
  if (key.kind === 'openai-compatible') {
    return { ...env, [OPENCODE_KEY_VAR]: key.secret, OPENCODE_CONFIG_CONTENT: opencodeConfig(key) };
  }
  const name = KEY_VARS[key.kind];
  return name === undefined ? env : { ...env, [name]: key.secret };
}

export async function acpEnv(agent: AcpAgentId, key?: AcpKey): Promise<Env> {
  return buildAcpEnv(await userEnv(), agent, key);
}
