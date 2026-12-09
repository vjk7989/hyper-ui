import type { AcpAgentId } from '@studio/events';

import { CATALOG } from '../../engines/catalog.js';
import type { Env } from '../../env/shell-env.js';
import type { AgentBackend } from '../backend.js';
import { acpEnv, type AcpKey } from './env.js';
import { AcpSession, type AcpSessionOptions } from './session.js';
import type { AcpLaunch } from './spawn.js';

/** Unverified against a real Gemini CLI: the session calls `authenticate` only when the agent lists it. */
const GEMINI_KEY_METHOD = 'gemini-api-key';

export async function acpLaunch(agent: AcpAgentId, cwd: string, key: AcpKey | undefined, buildEnv: (agent: AcpAgentId, key?: AcpKey) => Promise<Env> = acpEnv): Promise<AcpLaunch> {
  const entry = CATALOG.find((candidate) => candidate.id === agent)?.acp;
  return { bin: entry?.bin ?? '', args: entry?.args ?? [], cwd, env: await buildEnv(agent, key) };
}

export function createAcpSession(options: Omit<AcpSessionOptions, 'launch' | 'authMethodId'> & { key?: AcpKey }): AgentBackend {
  const { key, ...rest } = options;
  return new AcpSession({
    ...rest,
    ...(key !== undefined && options.acpAgent === 'gemini' ? { authMethodId: GEMINI_KEY_METHOD } : {}),
    launch: () => acpLaunch(options.acpAgent, options.cwd, key),
  });
}
