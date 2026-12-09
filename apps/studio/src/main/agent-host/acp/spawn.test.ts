import { describe, expect, it } from 'bun:test';
import { methods } from '@agentclientprotocol/sdk';
import { tmpdir } from 'node:os';

import { fixtureLaunch, type FixtureScript } from './fake-agent.test-support.js';
import { spawnAcp, type AcpHandlers, type AcpProcess } from './spawn.js';

const cwd = tmpdir();
const quiet: AcpHandlers = {
  onUpdate: () => undefined,
  onPermission: async () => ({ outcome: { outcome: 'cancelled' } }),
};

async function start(script: FixtureScript, handlers: AcpHandlers = quiet, env: Record<string, string> = {}): Promise<AcpProcess> {
  const result = await spawnAcp({ ...fixtureLaunch(script, env), cwd }, handlers);
  if (result.status !== 'started') throw new Error('fixture did not start');
  return result.acp;
}

const alive = (pid: number): boolean => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};

describe('spawnAcp', () => {
  it('initializes the fixture agent', async () => {
    const acp = await start('image-capable');
    const init = await acp.initialize();
    expect(init.protocolVersion).toBe(1);
    expect(init.agentCapabilities?.promptCapabilities?.image).toBe(true);
    await acp.close();
  });

  it('reports a missing binary', async () => {
    const result = await spawnAcp({ bin: 'hyperui-no-such-agent', args: [], cwd, env: process.env as Record<string, string> }, quiet);
    expect(result).toEqual({ status: 'missing' });
  });

  it('reports an absolute path that does not exist as missing', async () => {
    const result = await spawnAcp({ bin: `${cwd}/hyperui-no-such-agent`, args: [], cwd, env: process.env as Record<string, string> }, quiet);
    expect(result).toEqual({ status: 'missing' });
  });

  it('delivers session updates to the handler', async () => {
    const updates: string[] = [];
    const acp = await start('ok-text', { ...quiet, onUpdate: (_id, update) => void updates.push(update.sessionUpdate) });
    await acp.initialize();
    const session = await acp.agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
    const done = await acp.agent.request(methods.agent.session.prompt, { sessionId: session.sessionId, prompt: [{ type: 'text', text: 'hi' }] });
    expect(done.stopReason).toBe('end_turn');
    expect(updates).toEqual(['agent_message_chunk', 'agent_message_chunk']);
    await acp.close();
  });

  it('answers a permission request through the handler', async () => {
    const updates: string[] = [];
    const acp = await start('permission', {
      onUpdate: (_id, update) => void (update.sessionUpdate === 'agent_message_chunk' && update.content.type === 'text' && updates.push(update.content.text)),
      onPermission: async (request) => ({ outcome: { outcome: 'selected', optionId: request.options[0]!.optionId } }),
    });
    await acp.initialize();
    const session = await acp.agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
    await acp.agent.request(methods.agent.session.prompt, { sessionId: session.sessionId, prompt: [{ type: 'text', text: 'go' }] });
    expect(updates).toEqual(['outcome:ao']);
    await acp.close();
  });

  it('rejects the in-flight prompt when the agent crashes mid-turn', async () => {
    const acp = await start('crash-mid-turn');
    await acp.initialize();
    const session = await acp.agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
    const prompt = acp.agent.request(methods.agent.session.prompt, { sessionId: session.sessionId, prompt: [{ type: 'text', text: 'go' }] });
    expect(await prompt.then(() => 'resolved', (error: Error) => error.message)).toBe('ACP connection closed');
    expect((await acp.exited).code).toBe(3);
    await acp.close();
  });

  it('surfaces an authentication error from session/new', async () => {
    const acp = await start('auth-required');
    const init = await acp.initialize();
    expect(init.authMethods?.[0]?.id).toBe('fixture-login');
    const failure = await acp.agent.request(methods.agent.session.new, { cwd, mcpServers: [] }).then(() => undefined, (error: { code: number }) => error);
    expect(failure?.code).toBe(-32000);
    await acp.close();
  });

  it('close can be called twice and after the process has exited', async () => {
    const acp = await start('crash-mid-turn');
    await acp.initialize();
    const session = await acp.agent.request(methods.agent.session.new, { cwd, mcpServers: [] });
    void acp.agent.request(methods.agent.session.prompt, { sessionId: session.sessionId, prompt: [{ type: 'text', text: 'go' }] }).catch(() => undefined);
    await acp.exited;
    await Promise.all([acp.close(), acp.close()]);
    expect(alive(acp.pid!)).toBe(false);
  });

  it('close ends a process that is still initializing', async () => {
    const acp = await start('slow-init');
    const pid = acp.pid!;
    const pending = acp.initialize().catch(() => 'closed');
    await acp.close();
    expect(await pending).toBe('closed');
    expect(alive(pid)).toBe(false);
  });
});
