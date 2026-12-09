import { afterAll, afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanupTempFixtures, makeStateRoot } from '@studio/fixtures';

import { inertToolSinks } from '../appserver/tools.js';
import { startAcpToolServer, type AcpToolServer } from './tools-server.js';

const saved = process.env['STUDIO_STATE_ROOT'];
let root: string;
const open: AcpToolServer[] = [];

beforeEach(() => {
  root = makeStateRoot({ name: 'acp-tools-server' });
  process.env['STUDIO_STATE_ROOT'] = root;
});

afterEach(async () => {
  await Promise.all(open.splice(0).map((server) => server.close()));
});

afterAll(() => {
  if (saved === undefined) delete process.env['STUDIO_STATE_ROOT'];
  else process.env['STUDIO_STATE_ROOT'] = saved;
  cleanupTempFixtures();
});

async function start(sessionId: string): Promise<AcpToolServer> {
  const server = await startAcpToolServer(inertToolSinks(), sessionId);
  expect(server).toBeDefined();
  open.push(server!);
  return server!;
}

type HttpEntry = { type: 'http'; name: string; url: string; headers: { name: string; value: string }[] };

function http(server: AcpToolServer): HttpEntry {
  const [entry] = server.servers(true) as HttpEntry[];
  return entry!;
}

function bearer(entry: HttpEntry): string {
  return entry.headers.find((header) => header.name === 'Authorization')!.value.slice('Bearer '.length);
}

async function initialize(url: string, token: string): Promise<number> {
  const response = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', Authorization: `Bearer ${token}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-03-26', capabilities: {}, clientInfo: { name: 'test', version: '0' } } }),
  });
  await response.arrayBuffer();
  return response.status;
}

describe('startAcpToolServer', () => {
  it('offers nothing to an agent without http when no stdio bridge exists', async () => {
    const server = await start('s-none');
    expect(server.servers(false)).toEqual([]);
  });

  it('offers one http entry with a Bearer header and keeps the token out of the URL', async () => {
    const server = await start('s-http');
    const entries = server.servers(true);
    expect(entries).toHaveLength(1);
    const entry = entries[0] as HttpEntry;
    expect(entry.type).toBe('http');
    expect(entry.url).toStartWith('http://127.0.0.1:');
    const token = bearer(entry);
    expect(token.length).toBeGreaterThan(0);
    expect(entry.headers).toEqual([{ name: 'Authorization', value: `Bearer ${token}` }]);
    expect(entry.url).not.toContain(token);
    expect(await initialize(entry.url, token)).toBe(200);
  });

  it('close removes the session directory and a second close does not throw', async () => {
    const server = await startAcpToolServer(inertToolSinks(), 's-close');
    const dir = join(root, 'acp-tools', 's-close');
    expect(existsSync(dir)).toBe(true);
    await server!.close();
    expect(existsSync(dir)).toBe(false);
    await server!.close();
    expect(existsSync(dir)).toBe(false);
  });

  it('refuses the token after close', async () => {
    const server = await startAcpToolServer(inertToolSinks(), 's-closed');
    const entry = http(server!);
    await server!.close();
    await expect(initialize(entry.url, bearer(entry))).rejects.toThrow();
  });

  it('gives two sessions their own token and directory, and one token cannot call the other server', async () => {
    const first = http(await start('s-a'));
    const second = http(await start('s-b'));
    expect(bearer(first)).not.toBe(bearer(second));
    expect(first.url).not.toBe(second.url);
    expect(existsSync(join(root, 'acp-tools', 's-a', 'mcp.json'))).toBe(true);
    expect(existsSync(join(root, 'acp-tools', 's-b', 'mcp.json'))).toBe(true);
    expect(await initialize(second.url, bearer(first))).toBe(404);
    expect(await initialize(first.url, bearer(second))).toBe(404);
    expect(await initialize(first.url, bearer(first))).toBe(200);
    expect(await initialize(second.url, bearer(second))).toBe(200);
  });

  it('closing one session leaves the other session directory and server alone', async () => {
    const a = await startAcpToolServer(inertToolSinks(), 's-keep-a');
    const b = await start('s-keep-b');
    await a!.close();
    expect(existsSync(join(root, 'acp-tools', 's-keep-b'))).toBe(true);
    const entry = http(b);
    expect(await initialize(entry.url, bearer(entry))).toBe(200);
  });
});
