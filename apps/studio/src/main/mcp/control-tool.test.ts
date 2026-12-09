import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

let shots = 0;
const contents = {
  isDestroyed: () => false,
  getZoomFactor: () => 1,
  executeJavaScript: async () => ({ x: 1, y: 1 }),
  sendInputEvent: () => undefined,
  insertText: async () => undefined,
  capturePage: async () => {
    shots += 1;
    const n = shots;
    return { toPNG: () => Buffer.from(`png-${n}`), getSize: () => ({ width: n, height: n }) };
  },
};
let active = false;
const realHost = await import('../tabs/host.js');
const realTabHost = realHost.tabHost;
mock.module('../tabs/host.js', () => ({
  ...realHost,
  tabHost: (() =>
    active ? { chromeContents: contents, activeContents: () => contents, state: () => ({ tabs: [], activeId: undefined }) } : realTabHost()) as never,
}));

const { registerControlTool } = await import('./control-tool.js');
const { UI_DECLARATION } = await import('../control/contract.js');

type CallResult = { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean };

async function connected(counted: Parameters<typeof registerControlTool>[1] = (_name, handler) => handler) {
  const server = new McpServer({ name: 'onlook', version: '0' });
  registerControlTool(server, counted);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  await server.connect(serverSide);
  const client = new Client({ name: 'test', version: '0' });
  await client.connect(clientSide);
  return {
    client,
    close: async () => {
      await client.close();
      await server.close();
    },
  };
}

async function call(args: Record<string, unknown>): Promise<CallResult> {
  const { client, close } = await connected();
  try {
    return (await client.callTool({ name: 'run_script', arguments: args })) as CallResult;
  } finally {
    await close();
  }
}

async function rejected(args: Record<string, unknown>): Promise<boolean> {
  try {
    const out = await call(args);
    return out.isError === true;
  } catch {
    return true;
  }
}

beforeEach(() => {
  active = true;
  shots = 0;
});
afterAll(() => {
  active = false;
});

describe('run_script', () => {
  it('is listed with its description, input and annotations', async () => {
    const { client, close } = await connected();
    try {
      const { tools } = await client.listTools();
      expect(tools.map((t) => t.name)).toEqual(['run_script']);
      const [tool] = tools;
      expect(tool!.description).toContain(UI_DECLARATION);
      expect(tool!.description!.indexOf(UI_DECLARATION)).toBeGreaterThan(0);
      expect(Object.keys(tool!.inputSchema.properties ?? {})).toEqual(['code']);
      expect(tool!.inputSchema.required).toEqual(['code']);
      expect(tool!.annotations).toMatchObject({ title: 'Run a UI script', destructiveHint: true, openWorldHint: false });
    } finally {
      await close();
    }
  });

  it('returns the result and logs as one text block', async () => {
    const out = await call({ code: 'console.log("hi"); return { a: 1 }' });
    expect(out.isError).toBeUndefined();
    expect(out.content).toEqual([{ type: 'text', text: JSON.stringify({ result: { a: 1 }, logs: ['hi'] }) }]);
  });

  it('returns null for a script with no return', async () => {
    const out = await call({ code: 'await ui.click("t1")' });
    expect(JSON.parse(out.content[0]!.text!)).toEqual({ result: null, logs: [] });
  });

  it('puts the text block first, then each screenshot in order', async () => {
    const out = await call({ code: 'const a = await ui.screenshot(); const b = await ui.screenshot("chrome"); return [a, b]' });
    expect(out.content).toEqual([
      { type: 'text', text: JSON.stringify({ result: [{ width: 1, height: 1 }, { width: 2, height: 2 }], logs: [] }) },
      { type: 'image', data: Buffer.from('png-1').toString('base64'), mimeType: 'image/png' },
      { type: 'image', data: Buffer.from('png-2').toString('base64'), mimeType: 'image/png' },
    ]);
  });

  it('marks a thrown script isError with the error and logs', async () => {
    const out = await call({ code: 'console.log("before"); throw new Error("nope")' });
    expect(out.isError).toBe(true);
    expect(out.content).toEqual([{ type: 'text', text: JSON.stringify({ error: 'nope', logs: ['before'] }) }]);
  });

  it('sends no images on failure even after a screenshot', async () => {
    const out = await call({ code: 'await ui.screenshot(); throw "late"' });
    expect(out.isError).toBe(true);
    expect(out.content).toHaveLength(1);
    expect(JSON.parse(out.content[0]!.text!)).toEqual({ error: 'late', logs: [] });
  });

  it('starts each call with an empty image sink', async () => {
    const { client, close } = await connected();
    try {
      await client.callTool({ name: 'run_script', arguments: { code: 'await ui.screenshot()' } });
      const second = (await client.callTool({ name: 'run_script', arguments: { code: 'return 1' } })) as CallResult;
      expect(second.content).toHaveLength(1);
    } finally {
      await close();
    }
  });

  it('rejects empty, missing and non-string code by schema', async () => {
    expect(await rejected({ code: '' })).toBe(true);
    expect(await rejected({})).toBe(true);
    expect(await rejected({ code: 5 })).toBe(true);
  });

  it('runs through the counted wrapper under its own name', async () => {
    const names: string[] = [];
    const { client, close } = await connected((name, handler) => {
      names.push(name);
      return handler;
    });
    try {
      await client.callTool({ name: 'run_script', arguments: { code: 'return 1' } });
      expect(names).toEqual(['run_script']);
    } finally {
      await close();
    }
  });
});

describe('run_script among the outside tools', () => {
  it('is added to the existing tools and reports only its name and outcome to telemetry', async () => {
    const { registerTools } = await import('./tools.js');
    const calls: unknown[][] = [];
    const server = new McpServer({ name: 'onlook', version: '0' });
    registerTools(server, 'claude-code', { called: (...args: unknown[]) => calls.push(args) } as never, 'claude-code');
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    await server.connect(serverSide);
    const client = new Client({ name: 'test', version: '0' });
    await client.connect(clientSide);
    try {
      const names = (await client.listTools()).tools.map((t) => t.name);
      expect(names.filter((n) => n === 'run_script')).toHaveLength(1);
      expect(names).toContain('resize_frame');
      expect(names).toContain('delete_project_file');
      await client.callTool({ name: 'run_script', arguments: { code: 'console.log("SECRET_LOG"); return "SECRET_RESULT"' } });
      await client.callTool({ name: 'run_script', arguments: { code: 'throw "SECRET_ERROR"' } });
      expect(calls).toEqual([
        ['run_script', 'ok'],
        ['run_script', 'error'],
      ]);
      expect(JSON.stringify(calls)).not.toContain('SECRET');
    } finally {
      await client.close();
      await server.close();
    }
  });
});
