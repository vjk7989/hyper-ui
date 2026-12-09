import { describe, expect, it } from 'bun:test';

import type { AcpAgentId } from '@studio/events';

import { buildAcpEnv, type AcpKey } from './env.js';
import { acpLaunch } from './index.js';

const base = { PATH: '/usr/bin' };
const build = async (agent: AcpAgentId, key?: AcpKey) => buildAcpEnv(base, agent, key, 'linux');

describe('acpLaunch', () => {
  it('puts the key in the environment and never in the arguments', async () => {
    const launch = await acpLaunch('gemini', '/p', { kind: 'gemini', secret: 'SECRET' }, build);
    expect(launch.env['GEMINI_API_KEY']).toBe('SECRET');
    expect(launch.args.join(' ')).not.toContain('SECRET');
    expect(launch).toMatchObject({ bin: 'gemini', cwd: '/p' });
  });

  it('keeps every accepted key out of the bin and the arguments of every agent', async () => {
    const keys: [AcpAgentId, AcpKey][] = [
      ['gemini', { kind: 'gemini', secret: 'SECRET' }],
      ['opencode', { kind: 'openai-compatible', secret: 'SECRET', baseUrl: 'https://llm.example/v1', model: 'm' }],
      ['pi', { kind: 'openai', secret: 'SECRET' }],
      ['pi', { kind: 'anthropic', secret: 'SECRET' }],
      ['pi', { kind: 'gemini', secret: 'SECRET' }],
    ];
    for (const [agent, key] of keys) {
      const launch = await acpLaunch(agent, '/p', key, build);
      expect(Object.values(launch.env)).toContain('SECRET');
      expect([launch.bin, ...launch.args].join(' ')).not.toContain('SECRET');
    }
  });

  it('leaves the key out when there is none', async () => {
    const launch = await acpLaunch('gemini', '/p', undefined, build);
    expect(launch.env['GEMINI_API_KEY']).toBeUndefined();
  });
});
