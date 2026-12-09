import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const ACCEPT = 'application/json, text/event-stream';

const USAGE = 'usage: run <file|-> | eval "<code>" | snapshot | click <target> | type <target> <text> | press <key> [mod,...] | text [target] | errors [since] | screenshot <out.png> | tabs';

class CliError extends Error {}

function readConnection(dir) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(join(dir, 'mcp.json'), 'utf8'));
  } catch {
    throw new CliError('mcp.json not found or unreadable: is Hyper UI running?');
  }
  if (typeof parsed?.url !== 'string' || typeof parsed?.token !== 'string') throw new CliError('mcp.json has no url or token');
  return parsed;
}

function parseBody(body, contentType) {
  if (!contentType.includes('text/event-stream')) return body.trim() === '' ? undefined : JSON.parse(body);
  const messages = body.split('\n').filter((line) => line.startsWith('data:')).map((line) => JSON.parse(line.slice(5)));
  return messages.find((message) => message.result !== undefined || message.error !== undefined) ?? messages.at(-1);
}

async function post(connection, message, sessionId) {
  const headers = { 'content-type': 'application/json', accept: ACCEPT, authorization: `Bearer ${connection.token}` };
  if (sessionId !== undefined) headers['mcp-session-id'] = sessionId;
  let res;
  try {
    res = await fetch(connection.url, { method: 'POST', headers, body: JSON.stringify(message) });
  } catch {
    throw new CliError('Hyper UI did not answer: is it running?');
  }
  if (!res.ok) throw new CliError(`HTTP ${String(res.status)}`);
  const reply = parseBody(await res.text(), res.headers.get('content-type') ?? '');
  if (reply?.error !== undefined) throw new CliError(reply.error.message ?? 'MCP error');
  return { reply, sessionId: res.headers.get('mcp-session-id') ?? sessionId };
}

async function callRunScript(connection, code) {
  const init = await post(connection, {
    jsonrpc: '2.0',
    id: 1,
    method: 'initialize',
    params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'hyperui-cli', version: '1.0.0' } },
  });
  const sessionId = init.sessionId;
  try {
    await post(connection, { jsonrpc: '2.0', method: 'notifications/initialized' }, sessionId);
    const call = await post(connection, { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'run_script', arguments: { code } } }, sessionId);
    return call.reply?.result;
  } finally {
    if (sessionId !== undefined) {
      await fetch(connection.url, { method: 'DELETE', headers: { authorization: `Bearer ${connection.token}`, 'mcp-session-id': sessionId } }).catch(() => undefined);
    }
  }
}

const target = (value) => JSON.stringify(value.startsWith('text=') ? { text: value.slice(5) } : value);

function need(value, usage) {
  if (value === undefined) throw new CliError(`usage: ${usage}`);
  return value;
}

function codeFor(command, args) {
  switch (command) {
    case 'run': {
      const file = need(args[0], 'run <file|->');
      return readFileSync(file === '-' ? 0 : file, 'utf8');
    }
    case 'eval':
      return need(args[0], 'eval "<code>"');
    case 'snapshot':
      return 'return await ui.snapshot()';
    case 'click':
      return `await ui.click(${target(need(args[0], 'click <target>'))})`;
    case 'type':
      return `await ui.type(${target(need(args[0], 'type <target> <text>'))}, ${JSON.stringify(need(args[1], 'type <target> <text>'))})`;
    case 'press':
      return `await ui.press(${JSON.stringify(need(args[0], 'press <key> [mod,...]'))}${args[1] === undefined ? '' : `, ${JSON.stringify(args[1].split(','))}`})`;
    case 'text':
      return `return await ui.text(${args[0] === undefined ? '' : target(args[0])})`;
    case 'errors':
      return `return await ui.errors(${args[0] === undefined ? '' : String(Number(args[0]))})`;
    case 'screenshot':
      need(args[0], 'screenshot <out.png>');
      return 'return await ui.screenshot()';
    case 'tabs':
      return 'return await ui.tabs()';
    default:
      throw new CliError(`unknown command: ${String(command)}\n${USAGE}`);
  }
}

export async function runCli(argv, dir = dirname(fileURLToPath(import.meta.url))) {
  try {
    const [command, ...args] = argv;
    const code = codeFor(command, args);
    const result = await callRunScript(readConnection(dir), code);
    const blocks = result?.content ?? [];
    const first = blocks.find((block) => block.type === 'text');
    let body = {};
    let raw;
    if (first !== undefined) {
      try {
        const parsed = JSON.parse(first.text);
        body = typeof parsed === 'object' && parsed !== null ? parsed : { result: parsed };
      } catch {
        raw = first.text;
      }
    }
    if (result?.isError === true) throw new CliError(raw ?? body.error ?? 'run_script failed');
    for (const line of body.logs ?? []) process.stderr.write(`${line}\n`);
    if (command === 'screenshot') {
      const image = blocks.find((block) => block.type === 'image');
      if (image === undefined) throw new CliError('no screenshot returned');
      writeFileSync(args[0], Buffer.from(image.data, 'base64'));
    }
    process.stdout.write(`${raw ?? JSON.stringify(body.result ?? null)}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = await runCli(process.argv.slice(2));
}
