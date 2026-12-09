import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'bun:test';
import { spawn } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runCli } from './cli.mjs';

const CLI = fileURLToPath(new URL('./cli.mjs', import.meta.url));
const TOKEN = 'right-token';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

type Seen = { method: string; headers: IncomingMessage['headers']; body: any };
type ToolResult = { content: unknown[]; isError?: boolean };

const fake: { mode: 'json' | 'sse'; seen: Seen[]; result: ToolResult; status?: number; rpcError?: boolean; noSession?: boolean } = {
  mode: 'json',
  seen: [],
  result: { content: [] },
};

function reply(res: ServerResponse, message: unknown, extra: Record<string, string> = {}) {
  if (fake.mode === 'sse') {
    res.writeHead(200, { 'content-type': 'text/event-stream', ...extra });
    res.end(`event: message\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{}}\n\nevent: message\ndata: ${JSON.stringify(message)}\n\n`);
  } else {
    res.writeHead(200, { 'content-type': 'application/json', ...extra });
    res.end(JSON.stringify(message));
  }
}

let server: Server;
let url = '';
beforeAll(async () => {
  server = createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', () => {
      const body = raw === '' ? undefined : JSON.parse(raw);
      fake.seen.push({ method: req.method ?? '', headers: req.headers, body });
      if (req.headers.authorization !== `Bearer ${TOKEN}`) {
        res.writeHead(404).end();
        return;
      }
      if (fake.status !== undefined) {
        res.writeHead(fake.status).end();
        return;
      }
      if (req.method === 'DELETE') {
        res.writeHead(200).end();
        return;
      }
      if (body.method === 'initialize') {
        reply(res, { jsonrpc: '2.0', id: body.id, result: { protocolVersion: '2025-03-26', capabilities: {}, serverInfo: { name: 'fake', version: '0' } } }, fake.noSession ? {} : { 'mcp-session-id': 'sess-1' });
        return;
      }
      if (body.method === 'notifications/initialized') {
        res.writeHead(202).end();
        return;
      }
      if (fake.rpcError) {
        reply(res, { jsonrpc: '2.0', id: body.id, error: { code: -32602, message: 'Invalid arguments for tool run_script' } });
        return;
      }
      reply(res, { jsonrpc: '2.0', id: body.id, result: fake.result });
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', () => r()));
  const address = server.address() as { port: number };
  url = `http://127.0.0.1:${address.port}/mcp`;
});
afterAll(() => {
  server.close();
});

const roots: string[] = [];
function stateDir(connection: unknown = { url, token: TOKEN }): string {
  const dir = mkdtempSync(join(tmpdir(), 'hyper ui state '));
  roots.push(dir);
  if (connection !== null) writeFileSync(join(dir, 'mcp.json'), typeof connection === 'string' ? connection : JSON.stringify(connection));
  return dir;
}

const text = (body: unknown): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(body) }] });

let out = '';
let err = '';
const realOut = process.stdout.write.bind(process.stdout);
const realErr = process.stderr.write.bind(process.stderr);
beforeEach(() => {
  fake.mode = 'json';
  fake.seen = [];
  fake.result = text({ result: null, logs: [] });
  fake.status = undefined;
  fake.rpcError = false;
  fake.noSession = false;
  out = '';
  err = '';
  process.stdout.write = ((chunk: string) => ((out += chunk), true)) as never;
  process.stderr.write = ((chunk: string) => ((err += chunk), true)) as never;
});
afterEach(() => {
  process.stdout.write = realOut;
  process.stderr.write = realErr;
  for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true });
});

const called = () => fake.seen.find((s) => s.body?.method === 'tools/call');
const codeSent = () => called()?.body.params.arguments.code as string;

describe('the MCP exchange', () => {
  it('initializes, notifies, calls run_script with the session, then deletes the session', async () => {
    fake.result = text({ result: { ok: 1 }, logs: [] });
    expect(await runCli(['snapshot'], stateDir())).toBe(0);
    expect(fake.seen.map((s) => [s.method, s.body?.method])).toEqual([
      ['POST', 'initialize'],
      ['POST', 'notifications/initialized'],
      ['POST', 'tools/call'],
      ['DELETE', undefined],
    ]);
    const [init, note, call, del] = fake.seen;
    expect(init!.body.params.clientInfo.name).toBe('hyperui-cli');
    expect(init!.headers.accept).toBe('application/json, text/event-stream');
    expect(init!.headers['mcp-session-id']).toBeUndefined();
    for (const s of [note!, call!, del!]) expect(s.headers['mcp-session-id']).toBe('sess-1');
    for (const s of fake.seen) expect(s.headers.authorization).toBe(`Bearer ${TOKEN}`);
    expect(call!.body.params.name).toBe('run_script');
    expect(out).toBe('{"ok":1}\n');
  });

  it('reads an SSE reply, skipping notifications before the result', async () => {
    fake.mode = 'sse';
    fake.result = text({ result: 'from sse', logs: [] });
    expect(await runCli(['eval', 'return 1'], stateDir())).toBe(0);
    expect(out).toBe('"from sse"\n');
  });

  it('works without a session id and sends no DELETE', async () => {
    fake.noSession = true;
    expect(await runCli(['tabs'], stateDir())).toBe(0);
    expect(fake.seen.some((s) => s.method === 'DELETE')).toBe(false);
  });

  it('writes logs to stderr and the result as JSON on stdout', async () => {
    fake.result = text({ result: [1, 'a'], logs: ['one', 'two'] });
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('[1,"a"]\n');
    expect(err).toBe('one\ntwo\n');
  });

  it('prints null for a missing result', async () => {
    fake.result = text({ logs: [] });
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('null\n');
  });
});

describe('failures exit 1 with stderr', () => {
  it('a missing mcp.json, without contacting the server', async () => {
    expect(await runCli(['snapshot'], stateDir(null))).toBe(1);
    expect(err).toContain('mcp.json');
    expect(out).toBe('');
    expect(fake.seen).toEqual([]);
  });

  it('an unreadable or incomplete mcp.json', async () => {
    expect(await runCli(['snapshot'], stateDir('{not json'))).toBe(1);
    expect(err).toContain('mcp.json');
    err = '';
    expect(await runCli(['snapshot'], stateDir({ url }))).toBe(1);
    expect(err).toContain('no url or token');
  });

  it('a wrong token refused with 404', async () => {
    expect(await runCli(['snapshot'], stateDir({ url, token: 'wrong' }))).toBe(1);
    expect(err).toContain('HTTP 404');
    expect(out).toBe('');
    expect(fake.seen).toHaveLength(1);
  });

  it('an HTTP error from the server', async () => {
    fake.status = 500;
    expect(await runCli(['snapshot'], stateDir())).toBe(1);
    expect(err).toContain('HTTP 500');
  });

  it('a server that is not there', async () => {
    expect(await runCli(['snapshot'], stateDir({ url: 'http://127.0.0.1:1/mcp', token: TOKEN }))).toBe(1);
    expect(err).toContain('did not answer');
  });

  it('a JSON-RPC error, after deleting the session', async () => {
    fake.rpcError = true;
    expect(await runCli(['eval', 'x'], stateDir())).toBe(1);
    expect(err).toContain('Invalid arguments');
    expect(fake.seen.at(-1)!.method).toBe('DELETE');
  });

  it('a tool error, with its message', async () => {
    fake.result = { content: [{ type: 'text', text: JSON.stringify({ error: 'no element matches "x"', logs: [] }) }], isError: true };
    expect(await runCli(['click', 'x'], stateDir())).toBe(1);
    expect(err).toContain('no element matches');
    expect(out).toBe('');
  });

  it('an unknown or missing command, with usage, before contacting the server', async () => {
    expect(await runCli(['frobnicate'], stateDir())).toBe(1);
    expect(err).toContain('frobnicate');
    expect(err.toLowerCase()).toContain('usage');
    err = '';
    expect(await runCli([], stateDir())).toBe(1);
    expect(err).not.toBe('');
    expect(fake.seen).toEqual([]);
  });

  it('missing arguments, with usage', async () => {
    for (const argv of [['run'], ['eval'], ['click'], ['type', 'x'], ['type'], ['press'], ['screenshot']]) {
      err = '';
      expect(await runCli(argv, stateDir())).toBe(1);
      expect(err).toStartWith('usage: ');
    }
    expect(fake.seen).toEqual([]);
  });

  it('a run file that does not exist', async () => {
    expect(await runCli(['run', join(tmpdir(), 'no such dir', 'x.js')], stateDir())).toBe(1);
    expect(fake.seen).toEqual([]);
  });

  it('a screenshot reply with no image', async () => {
    const dir = stateDir();
    expect(await runCli(['screenshot', join(dir, 'out.png')], dir)).toBe(1);
    expect(err).toContain('no screenshot');
    expect(existsSync(join(dir, 'out.png'))).toBe(false);
  });
});

describe('a tool reply whose text is not JSON', () => {
  const raw = (body: string, isError?: boolean): ToolResult => ({ content: [{ type: 'text', text: body }], ...(isError === undefined ? {} : { isError }) });

  it('prints an error text to stderr and exits 1', async () => {
    fake.result = raw('MCP error -32602: Tool run_script not found', true);
    expect(await runCli(['snapshot'], stateDir())).toBe(1);
    expect(err).toBe('MCP error -32602: Tool run_script not found\n');
    expect(out).toBe('');
  });

  it('prints a plain text to stdout and exits 0', async () => {
    fake.result = raw('just some words');
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('just some words\n');
    expect(err).toBe('');
  });

  it('treats isError false like no error', async () => {
    fake.result = raw('words', false);
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('words\n');
  });

  it('exits 1 for an empty error text', async () => {
    fake.result = raw('', true);
    expect(await runCli(['eval', 'x'], stateDir())).toBe(1);
    expect(out).toBe('');
  });

  it('reads only the first text block', async () => {
    fake.result = { content: [{ type: 'image', data: 'AA==', mimeType: 'image/png' }, { type: 'text', text: 'first' }, { type: 'text', text: '{"result":2}' }] };
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('first\n');
  });

  it('reads the same text over SSE', async () => {
    fake.mode = 'sse';
    fake.result = raw('MCP error -32602: Tool run_script not found', true);
    expect(await runCli(['tabs'], stateDir())).toBe(1);
    expect(err).toContain('Tool run_script not found');
  });

  it('never reports a screenshot written when it wrote none', async () => {
    const dir = stateDir();
    fake.result = { content: [{ type: 'text', text: 'not json' }, { type: 'image', data: PNG.toString('base64'), mimeType: 'image/png' }] };
    const target = join(dir, 'shot.png');
    const code = await runCli(['screenshot', target], dir);
    expect(code === 1 || existsSync(target)).toBe(true);
  });
});

describe('a tool reply whose text is JSON', () => {
  it('still reports an error body', async () => {
    fake.result = { content: [{ type: 'text', text: JSON.stringify({ error: 'boom', logs: ['l'] }) }], isError: true };
    expect(await runCli(['eval', 'x'], stateDir())).toBe(1);
    expect(err).toBe('boom\n');
  });

  it('falls back to a generic message for an error body without error', async () => {
    fake.result = { content: [{ type: 'text', text: '{}' }], isError: true };
    expect(await runCli(['eval', 'x'], stateDir())).toBe(1);
    expect(err).toBe('run_script failed\n');
  });

  it('treats a reply with no text block as an empty body', async () => {
    fake.result = { content: [] };
    expect(await runCli(['eval', 'x'], stateDir())).toBe(0);
    expect(out).toBe('null\n');
  });

  it('handles JSON text that is not an object', async () => {
    for (const body of ['42', 'null', '"str"']) {
      fake.result = { content: [{ type: 'text', text: body }] };
      out = '';
      err = '';
      expect({ body, code: await runCli(['eval', 'x'], stateDir()) }).toEqual({ body, code: 0 });
    }
  });
});

describe('commands', () => {
  it('maps each command to its snippet', async () => {
    const cases: [string[], string][] = [
      [['eval', 'return 2'], 'return 2'],
      [['snapshot'], 'return await ui.snapshot()'],
      [['click', 't3'], 'await ui.click("t3")'],
      [['click', 'text=Settings'], 'await ui.click({"text":"Settings"})'],
      [['click', 'text='], 'await ui.click({"text":""})'],
      [['click', '[data-testid="a b"]'], 'await ui.click("[data-testid=\\"a b\\"]")'],
      [['type', 'text=Name', 'He said "hi"'], 'await ui.type({"text":"Name"}, "He said \\"hi\\"")'],
      [['press', 'Enter'], 'await ui.press("Enter")'],
      [['press', 'a', 'shift,control'], 'await ui.press("a", ["shift","control"])'],
      [['text'], 'return await ui.text()'],
      [['text', 'text=Title'], 'return await ui.text({"text":"Title"})'],
      [['errors'], 'return await ui.errors()'],
      [['errors', '12'], 'return await ui.errors(12)'],
      [['tabs'], 'return await ui.tabs()'],
    ];
    for (const [argv, code] of cases) {
      fake.seen = [];
      expect(await runCli(argv, stateDir())).toBe(0);
      expect(codeSent()).toBe(code);
    }
  });

  it('keeps a non-numeric errors argument from injecting code', async () => {
    expect(await runCli(['errors', '1); globalThis.x = (1'], stateDir())).toBe(0);
    expect(codeSent()).toBe('return await ui.errors(NaN)');
  });

  it('runs a file from a path with spaces', async () => {
    const dir = stateDir();
    const sub = join(dir, 'my scripts');
    mkdirSync(sub);
    const file = join(sub, 'do it.js');
    writeFileSync(file, 'return "from file"');
    expect(await runCli(['run', file], dir)).toBe(0);
    expect(codeSent()).toBe('return "from file"');
  });

  it('writes the first image of a screenshot to a path with spaces', async () => {
    const dir = stateDir();
    fake.result = {
      content: [
        { type: 'text', text: JSON.stringify({ result: { width: 2, height: 3 }, logs: [] }) },
        { type: 'image', data: PNG.toString('base64'), mimeType: 'image/png' },
        { type: 'image', data: Buffer.from('second').toString('base64'), mimeType: 'image/png' },
      ],
    };
    const target = join(dir, 'shots here', 's 1.png');
    mkdirSync(join(dir, 'shots here'));
    expect(await runCli(['screenshot', target], dir)).toBe(0);
    expect(readFileSync(target).equals(PNG)).toBe(true);
    expect(out).toBe('{"width":2,"height":3}\n');
    expect(codeSent()).toBe('return await ui.screenshot()');
  });
});

describe('the published file run as a program', () => {
  function program(args: string[], stdin?: string): Promise<{ code: number | null; stdout: string; stderr: string }> {
    const dir = stateDir();
    const cli = join(dir, 'hyperui-cli.mjs');
    copyFileSync(CLI, cli);
    return new Promise((resolve) => {
      const child = spawn(process.execPath, [cli, ...args], { cwd: tmpdir(), stdio: ['pipe', 'pipe', 'pipe'] });
      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (c) => (stdout += c));
      child.stderr.on('data', (c) => (stderr += c));
      child.on('close', (code) => resolve({ code, stdout, stderr }));
      child.stdin.end(stdin ?? '');
    });
  }

  it('reads mcp.json beside itself and reads run - from stdin', async () => {
    fake.result = text({ result: 'piped', logs: [] });
    const got = await program(['run', '-'], 'return "piped"');
    expect(got).toEqual({ code: 0, stdout: '"piped"\n', stderr: '' });
    expect(codeSent()).toBe('return "piped"');
  });

  it('exits 1 for an unknown command', async () => {
    const got = await program(['nope']);
    expect(got.code).toBe(1);
    expect(got.stderr).toContain('nope');
    expect(got.stdout).toBe('');
  });

  it('uses only node: imports', () => {
    const source = readFileSync(CLI, 'utf8');
    const specifiers = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map((m) => m[1]);
    expect(specifiers.length).toBeGreaterThan(0);
    for (const s of specifiers) expect(s).toStartWith('node:');
    expect(source).not.toMatch(/\brequire\(/);
  });
});
