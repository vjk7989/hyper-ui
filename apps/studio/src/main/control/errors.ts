import electron from 'electron';
import { onCapturedError } from '../errors/index.js';
import { tabHost } from '../tabs/host.js';

export interface ControlErrorInput {
  source: 'console' | 'renderer-gone' | 'main';
  level: 'warning' | 'error';
  message: string;
  surface?: 'chrome' | 'tab' | 'other';
  url?: string;
  line?: number;
}

export type ControlError = ControlErrorInput & { seq: number; at: number };

const CAPACITY = 500;
const MESSAGE_LIMIT = 2048;

const ring: ControlError[] = [];
let seq = 0;
let installed = false;

export function noteControlError(entry: ControlErrorInput): void {
  ring.push({ ...entry, message: entry.message.slice(0, MESSAGE_LIMIT), seq: ++seq, at: Date.now() });
  if (ring.length > CAPACITY) ring.shift();
}

export function controlErrors(since = 0): ControlError[] {
  return ring.filter((entry) => entry.seq > since);
}

export function installControlErrors(app: Pick<typeof electron.app, 'on'> = electron.app): void {
  if (installed) return;
  installed = true;
  onCapturedError((message) => noteControlError({ source: 'main', level: 'error', message }));
  app.on('web-contents-created', (_event, contents) => {
    const surface = (): 'chrome' | 'tab' | 'other' => {
      if (tabHost()?.isBandContents(contents.id) === true) return 'chrome';
      return contents.getType() === 'window' || contents.getType() === 'webview' ? 'tab' : 'other';
    };
    contents.on('console-message', (event) => {
      const level = event.level === 'error' ? 'error' : event.level === 'warning' ? 'warning' : undefined;
      if (level === undefined) return;
      noteControlError({
        source: 'console',
        level,
        message: event.message,
        surface: surface(),
        url: event.sourceId,
        line: event.lineNumber,
      });
    });
    contents.on('render-process-gone', (_event, details) => {
      noteControlError({
        source: 'renderer-gone',
        level: 'error',
        message: `render process gone: ${details.reason}`,
        surface: surface(),
      });
    });
  });
}
