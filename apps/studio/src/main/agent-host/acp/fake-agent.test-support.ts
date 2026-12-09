import { createInterface } from 'node:readline';

const FIXTURE_SCRIPT_ENV = 'FAKE_ACP_SCRIPT';

export type FixtureScript =
  | 'ok-text'
  | 'thought-tool'
  | 'permission'
  | 'auth-required'
  | 'crash-mid-turn'
  | 'slow-init'
  | 'models'
  | 'image-capable'
  | 'load-session'
  | 'load-auth'
  | 'stop-reason'
  | 'tools';

export function fixtureLaunch(script: FixtureScript, env: Record<string, string> = {}): { bin: string; args: string[]; env: Record<string, string> } {
  return { bin: process.execPath, args: [import.meta.path], env: { ...(process.env as Record<string, string>), ...env, [FIXTURE_SCRIPT_ENV]: script } };
}

type Frame = { id?: number | string; method?: string; params?: Record<string, any>; result?: any };

const MODEL_OPTION = (value: string) => ({
  id: 'model', name: 'Model', type: 'select', category: 'model', currentValue: value,
  options: [{ value: 'm1', name: 'Model One' }, { value: 'm2', name: 'Model Two' }],
});

function run(script: string): void {
  const send = (frame: object): void => void process.stdout.write(`${JSON.stringify({ jsonrpc: '2.0', ...frame })}\n`);
  const reply = (id: Frame['id'], result: unknown): void => send({ id, result });
  const fail = (id: Frame['id'], code: number, message: string): void => send({ id, error: { code, message } });
  const update = (update: object): void => send({ method: 'session/update', params: { sessionId: 's1', update } });
  const chunk = (kind: 'agent_message_chunk' | 'agent_thought_chunk', text: string): void => update({ sessionUpdate: kind, content: { type: 'text', text } });

  let mcpServers: { url?: string; headers?: { name: string; value: string }[] }[] = [];
  let promptId: Frame['id'];
  let askId = 0;
  const endPrompt = (stopReason: string): void => {
    if (promptId === undefined) return;
    reply(promptId, { stopReason });
    promptId = undefined;
  };

  const callTool = async (): Promise<string> => {
    const server = mcpServers[0];
    if (server?.url === undefined) return 'no-mcp-server';
    const headers: Record<string, string> = { 'content-type': 'application/json', accept: 'application/json, text/event-stream' };
    for (const header of server.headers ?? []) headers[header.name] = header.value;
    const rpc = async (method: string, params: object, rpcId: number): Promise<any> => {
      const response = await fetch(server.url!, { method: 'POST', headers, body: JSON.stringify({ jsonrpc: '2.0', id: rpcId, method, params }) });
      return (await response.json()) as any;
    };
    await rpc('initialize', { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'fake-agent', version: '0' } }, 1);
    const listed = await rpc('tools/list', {}, 2);
    const names: string[] = (listed.result?.tools ?? []).map((tool: { name: string }) => tool.name);
    const called = await rpc('tools/call', { name: process.env['FAKE_ACP_TOOL'] ?? 'list_frames', arguments: {} }, 3);
    const text = (called.result?.content ?? []).map((part: { text?: string }) => part.text ?? '').join('');
    return JSON.stringify({ names, text });
  };

  const prompt = (id: Frame['id']): void => {
    promptId = id;
    if (script === 'crash-mid-turn') {
      chunk('agent_message_chunk', 'partial');
      setTimeout(() => process.exit(3), 50);
      return;
    }
    if (script === 'thought-tool') {
      chunk('agent_thought_chunk', 'thinking');
      update({ sessionUpdate: 'tool_call', toolCallId: 't1', title: 'Read a.txt', kind: 'read', status: 'pending', rawInput: { path: 'a.txt' } });
      update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'in_progress' });
      update({ sessionUpdate: 'tool_call_update', toolCallId: 't1', status: 'completed', content: [{ type: 'content', content: { type: 'text', text: 'file body' } }] });
      chunk('agent_message_chunk', 'done');
      endPrompt('end_turn');
      return;
    }
    if (script === 'permission') {
      askId = 1000;
      send({
        id: askId,
        method: 'session/request_permission',
        params: {
          sessionId: 's1',
          toolCall: { toolCallId: 't1', title: 'Write b.txt', kind: 'edit', status: 'pending', rawInput: { path: 'b.txt' } },
          options: [
            { optionId: 'ao', name: 'Allow once', kind: 'allow_once' },
            { optionId: 'aa', name: 'Allow always', kind: 'allow_always' },
            { optionId: 'ro', name: 'Reject once', kind: 'reject_once' },
            { optionId: 'ra', name: 'Reject always', kind: 'reject_always' },
          ],
        },
      });
      return;
    }
    if (script === 'stop-reason') {
      endPrompt(process.env['FAKE_ACP_STOP'] ?? 'end_turn');
      return;
    }
    if (script === 'tools') {
      void callTool().then((text) => {
        chunk('agent_message_chunk', text);
        endPrompt('end_turn');
      });
      return;
    }
    chunk('agent_message_chunk', 'Hello');
    chunk('agent_message_chunk', ' world');
    endPrompt('end_turn');
  };

  const respondToAsk = (frame: Frame): void => {
    const outcome = frame.result?.outcome;
    const label = outcome?.outcome === 'selected' ? outcome.optionId : 'cancelled';
    chunk('agent_message_chunk', `outcome:${label}`);
    endPrompt(outcome?.outcome === 'selected' ? 'end_turn' : 'cancelled');
  };

  const sessionResult = (): object => ({
    sessionId: 's1',
    ...(script === 'models' ? { configOptions: [MODEL_OPTION('m1')] } : {}),
  });

  const handle = (frame: Frame): void => {
    const { id, method } = frame;
    if (method === undefined) {
      if (id === askId && askId !== 0) respondToAsk(frame);
      return;
    }
    switch (method) {
      case 'initialize': {
        const result = {
          protocolVersion: 1,
          agentInfo: { name: 'fake-agent', version: '0.0.0' },
          agentCapabilities: {
            loadSession: script === 'load-session' || script === 'load-auth',
            promptCapabilities: { image: script === 'image-capable' },
            mcpCapabilities: { http: script === 'tools' },
          },
          authMethods: script === 'auth-required' ? [{ id: 'fixture-login', name: 'Fixture login' }] : [],
        };
        if (script === 'slow-init') setTimeout(() => reply(id, result), Number(process.env['FAKE_ACP_INIT_DELAY_MS'] ?? 60_000));
        else reply(id, result);
        return;
      }
      case 'authenticate':
        reply(id, {});
        return;
      case 'session/new':
        if (script === 'auth-required') fail(id, -32000, 'Authentication required');
        else {
          mcpServers = (frame.params?.['mcpServers'] as typeof mcpServers) ?? [];
          reply(id, sessionResult());
        }
        return;
      case 'session/load':
        if (script === 'load-auth') fail(id, -32000, 'Authentication required');
        else if (frame.params?.['sessionId'] !== 's1') fail(id, -32002, 'session not found');
        else {
          chunk('agent_message_chunk', 'earlier answer');
          reply(id, {});
        }
        return;
      case 'session/set_config_option':
        reply(id, { configOptions: [MODEL_OPTION(String(frame.params?.['value']))] });
        return;
      case 'session/prompt':
        prompt(id);
        return;
      case 'session/cancel':
        endPrompt('cancelled');
        return;
      default:
        if (id !== undefined) fail(id, -32601, `method not found: ${method}`);
    }
  };

  createInterface({ input: process.stdin }).on('line', (line) => {
    if (line.trim() !== '') handle(JSON.parse(line) as Frame);
  });
}

if (import.meta.main) run(process.env[FIXTURE_SCRIPT_ENV] ?? 'ok-text');
