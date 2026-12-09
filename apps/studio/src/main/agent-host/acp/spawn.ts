import {
  client,
  ndJsonStream,
  methods,
  PROTOCOL_VERSION,
  type ClientConnection,
  type ClientContext,
  type InitializeResponse,
  type RequestPermissionRequest,
  type RequestPermissionResponse,
  type SessionUpdate,
} from '@agentclientprotocol/sdk';
import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { Readable, Writable } from 'node:stream';

import type { Env } from '../../env/shell-env.js';
import { signalTree } from '../../env/child.js';
import { hostExecutable } from '../../env/executable.js';
import { executableCommand } from '../../env/windows.js';

const STDERR_TAIL_BYTES = 4096;

export interface AcpLaunch {
  bin: string;
  args: string[];
  cwd: string;
  env: Env;
}

export interface AcpHandlers {
  onUpdate(sessionId: string, update: SessionUpdate): void;
  onPermission(request: RequestPermissionRequest): Promise<RequestPermissionResponse>;
}

interface AcpExit {
  code: number | null;
  signal: NodeJS.Signals | null;
}

export interface AcpProcess {
  readonly pid: number | undefined;
  readonly agent: ClientContext;
  readonly exited: Promise<AcpExit>;
  /** Kept in memory for a failure message; never logged. */
  stderrTail(): string;
  initialize(): Promise<InitializeResponse>;
  close(): Promise<void>;
}

export type AcpSpawn = { status: 'missing' } | { status: 'started'; acp: AcpProcess };

export async function spawnAcp(launch: AcpLaunch, handlers: AcpHandlers): Promise<AcpSpawn> {
  const resolved = hostExecutable(launch.bin, launch.cwd, launch.env);
  if (resolved === undefined) return { status: 'missing' };
  const command = executableCommand(resolved, launch.args);
  const child = spawn(command.bin, command.args, {
    cwd: launch.cwd,
    env: launch.env,
    stdio: ['pipe', 'pipe', 'pipe'],
    shell: false,
    windowsHide: true,
    ...(command.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
  }) as ChildProcessWithoutNullStreams;

  const started = await new Promise<boolean>((resolve) => {
    child.once('spawn', () => resolve(true));
    child.once('error', () => resolve(false));
  });
  if (!started) return { status: 'missing' };

  let tail = '';
  child.stderr.setEncoding('utf8');
  child.stderr.on('data', (chunk: string) => {
    tail = (tail + chunk).slice(-STDERR_TAIL_BYTES);
  });
  // Unlistened, a write into an ended stdin reaches Electron as a crash dialog.
  child.stdin.on('error', () => undefined);

  const exited = new Promise<AcpExit>((resolve) => {
    child.once('exit', (code, signal) => resolve({ code, signal }));
  });

  const stream = ndJsonStream(Writable.toWeb(child.stdin), Readable.toWeb(child.stdout) as ReadableStream<Uint8Array>);
  const connection: ClientConnection = client({ name: 'hyper-ui' })
    .onNotification(methods.client.session.update, ({ params }) => handlers.onUpdate(params.sessionId, params.update))
    .onRequest(methods.client.session.requestPermission, ({ params }) => handlers.onPermission(params))
    .connect(stream);

  let closing: Promise<void> | undefined;
  const close = (): Promise<void> => {
    closing ??= (async () => {
      connection.close();
      if (child.pid !== undefined && child.exitCode === null && child.signalCode === null) {
        try {
          await signalTree(child.pid, 'SIGTERM');
        } catch {
          child.kill();
        }
      }
      await exited;
    })();
    return closing;
  };

  return {
    status: 'started',
    acp: {
      pid: child.pid,
      agent: connection.agent,
      exited,
      stderrTail: () => tail,
      initialize: () => connection.agent.request(methods.agent.initialize, { protocolVersion: PROTOCOL_VERSION, clientCapabilities: {}, clientInfo: { name: 'hyper-ui', version: '0' } }),
      close,
    },
  };
}
