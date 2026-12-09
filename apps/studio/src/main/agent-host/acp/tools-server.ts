import type { McpServer as AcpMcpServer } from '@agentclientprotocol/sdk';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

import { userEnv } from '../../env/shell-env.js';
import { log } from '../../log/index.js';
import { startMcpServer } from '../../mcp/server.js';
import { publishStdioBridge } from '../../mcp/stdio.js';
import { stateRoot } from '../../state/root.js';
import { STUDIO_MCP_SERVER } from '../tool-names.js';
import { studioToolDefinitions, type StudioToolSinks } from '../studio-tools.js';

const logger = log('agent-host');

let bridgeSource: string | undefined;

/** The bridge is bundled as text by the build, which only `main/mcp` can see. */
export function useStdioBridgeSource(source: string | undefined): void {
  bridgeSource = source;
}

export interface AcpToolServer {
  /** One stdio entry when this machine has a lasting `node`, else one http entry when the agent takes http. */
  servers(agentTakesHttp: boolean): AcpMcpServer[];
  close(): Promise<void>;
}

function buildServer(sinks: StudioToolSinks): McpServer {
  const server = new McpServer({ name: STUDIO_MCP_SERVER, version: '1.0.0' });
  for (const definition of studioToolDefinitions(sinks)) {
    server.registerTool(
      definition.name,
      { description: definition.description, inputSchema: definition.inputSchema, ...(definition.annotations === undefined ? {} : { annotations: definition.annotations }) } as never,
      definition.handler as never,
    );
  }
  return server;
}

/** Bound to one session's sinks, so the tools reach that Project and no other; the token is the session's own. */
export async function startAcpToolServer(sinks: StudioToolSinks, sessionId: string): Promise<AcpToolServer | undefined> {
  const dir = join(stateRoot(), 'acp-tools', sessionId);
  mkdirSync(dir, { recursive: true });
  const connectionFile = join(dir, 'mcp.json');
  const running = await startMcpServer({ port: 0, connectionFile, build: () => buildServer(sinks) });
  if (running === undefined) {
    rmSync(dir, { recursive: true, force: true });
    return undefined;
  }
  if (bridgeSource !== undefined) {
    await publishStdioBridge({ connectionFile, connection: running.connection, bridgeSource, env: userEnv });
  }
  let stdio: { command: string; args: string[] } | undefined;
  try {
    stdio = (JSON.parse(readFileSync(connectionFile, 'utf8')) as { stdio?: { command: string; args: string[] } }).stdio;
  } catch {
    logger.warn('acp tool connection file unreadable');
  }
  return {
    servers(agentTakesHttp) {
      if (stdio !== undefined) return [{ name: STUDIO_MCP_SERVER, command: stdio.command, args: stdio.args, env: [] }];
      if (agentTakesHttp) return [{ type: 'http', name: STUDIO_MCP_SERVER, url: running.connection.url, headers: [{ name: 'Authorization', value: `Bearer ${running.token}` }] }];
      return [];
    },
    async close() {
      await running.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
