import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import { UI_DECLARATION } from '../control/contract.js';
import { runScript } from '../control/run.js';
import { createUi } from '../control/ui.js';
import { outsideAnnotations, type OfferedToolName } from './offered.js';

type AnyResult = { content: unknown[]; isError?: boolean };
type Handler = (args: Record<string, unknown>, extra: unknown) => Promise<AnyResult>;

const DESCRIPTION = `Run a JavaScript snippet that drives Hyper UI's own window, both its chrome and the active tab's page. The snippet is the body of an async function: use await, and return a value to get it back. console.log output comes back as logs. Only \`ui\` and \`console\` exist inside. Call ui.snapshot() first to get refs to click.

${UI_DECLARATION}`;

export function registerControlTool(server: McpServer, counted: (name: OfferedToolName, handler: Handler) => Handler): void {
  server.registerTool(
    'run_script',
    {
      description: DESCRIPTION,
      inputSchema: { code: z.string().min(1) },
      annotations: outsideAnnotations('run_script', { title: 'Run a UI script', destructiveHint: true, openWorldHint: false }),
    },
    counted('run_script', async (args) => {
      const sink: { images: Array<{ data: string; mimeType: 'image/png' }> } = { images: [] };
      const outcome = await runScript(args['code'] as string, createUi(sink));
      if (!outcome.ok) return { content: [{ type: 'text', text: JSON.stringify({ error: outcome.error, logs: outcome.logs }) }], isError: true };
      const images = sink.images.map((image) => ({ type: 'image', data: image.data, mimeType: image.mimeType }));
      return { content: [{ type: 'text', text: JSON.stringify({ result: outcome.result, logs: outcome.logs }) }, ...images] };
    }) as never,
  );
}
