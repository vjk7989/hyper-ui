import type { WebContents } from 'electron';
import type { TabsState } from '@studio/events';
import { tabHost } from '../tabs/host.js';
import { controlErrors, type ControlError } from './errors.js';
import { resolveScript, snapshotScript, textScript, type Target } from './page.js';

type Surface = 'chrome' | 'tab';
type Image = { data: string; mimeType: 'image/png' };

export interface Ui {
  snapshot(surface?: Surface): Promise<unknown>;
  click(target: Target): Promise<void>;
  type(target: Target, text: string): Promise<void>;
  press(key: string, modifiers?: string[]): Promise<void>;
  waitFor(target: Target | number, timeoutMs?: number): Promise<void>;
  text(target?: Target): Promise<string>;
  screenshot(surface?: Surface): Promise<{ width: number; height: number }>;
  errors(since?: number): Promise<ControlError[]>;
  tabs(): Promise<TabsState['tabs']>;
  activeTab(): Promise<TabsState['tabs'][number] | undefined>;
}

const POLL_MS = 100;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function host() {
  const h = tabHost();
  if (!h) throw new Error('app not ready');
  return h;
}

function contentsOf(surface: Surface): WebContents {
  const h = host();
  const contents = surface === 'chrome' ? h.chromeContents : h.activeContents();
  if (!contents || contents.isDestroyed()) throw new Error(surface === 'chrome' ? 'app not ready' : 'no active tab');
  return contents;
}

const NO_MATCH = 'no element matches';

function surfacesFor(target: Target | undefined): Surface[] {
  if (target === undefined) return ['tab'];
  if (typeof target === 'string' && /^[ct]\d+$/.test(target)) return [target.startsWith('c') ? 'chrome' : 'tab'];
  const h = host();
  const tab = h.activeContents();
  return tab && !tab.isDestroyed() ? ['tab', 'chrome'] : ['chrome'];
}

async function onSurfaces<T>(target: Target | undefined, script: string): Promise<{ contents: WebContents; found: T }> {
  const surfaces = surfacesFor(target);
  let failure = new Error(NO_MATCH);
  for (const surface of surfaces) {
    const contents = contentsOf(surface);
    const found = (await contents.executeJavaScript(script)) as T | { error: string };
    if (typeof found === 'object' && found !== null && 'error' in found) {
      failure = new Error(found.error);
      if (!found.error.startsWith(NO_MATCH)) throw failure;
      continue;
    }
    return { contents, found: found as T };
  }
  throw failure;
}

async function resolve(target: Target): Promise<{ contents: WebContents; x: number; y: number }> {
  const { contents, found } = await onSurfaces<{ x: number; y: number }>(target, resolveScript(target));
  return { contents, x: found.x, y: found.y };
}

async function click(target: Target): Promise<WebContents> {
  const { contents, x, y } = await resolve(target);
  const zoom = contents.getZoomFactor();
  const at = { x: Math.round(x * zoom), y: Math.round(y * zoom) };
  contents.sendInputEvent({ type: 'mouseMove', ...at });
  contents.sendInputEvent({ type: 'mouseDown', ...at, button: 'left', clickCount: 1 });
  contents.sendInputEvent({ type: 'mouseUp', ...at, button: 'left', clickCount: 1 });
  return contents;
}

async function textOf(target?: Target): Promise<string> {
  const { found } = await onSurfaces<{ text: string }>(target, textScript(target));
  return found.text;
}

export function createUi(sink: { images: Image[] }): Readonly<Ui> {
  const snapshot = (surface: Surface) =>
    contentsOf(surface).executeJavaScript(snapshotScript(surface === 'chrome' ? 'c' : 't'));
  return Object.freeze<Ui>({
    async snapshot(surface) {
      if (surface) return snapshot(surface);
      return { chrome: await snapshot('chrome'), tab: await snapshot('tab') };
    },
    async click(target) {
      await click(target);
    },
    async type(target, text) {
      const contents = await click(target);
      await contents.insertText(text);
    },
    async press(key, modifiers = []) {
      const contents = contentsOf('tab');
      const event = { keyCode: key, modifiers: modifiers as never[] };
      contents.sendInputEvent({ type: 'keyDown', ...event });
      if (key.length === 1 && !modifiers.some((m) => m === 'control' || m === 'meta' || m === 'cmd')) {
        contents.sendInputEvent({ type: 'char', ...event });
      }
      contents.sendInputEvent({ type: 'keyUp', ...event });
    },
    async waitFor(target, timeoutMs = 5000) {
      if (typeof target === 'number') return sleep(target);
      const deadline = Date.now() + timeoutMs;
      for (;;) {
        try {
          await resolve(target);
          return;
        } catch (e) {
          if (!(e instanceof Error) || !e.message.startsWith(NO_MATCH)) throw e;
          if (Date.now() >= deadline) {
            const label = typeof target === 'string' ? target : `text=${target.text}`;
            throw new Error(`timed out waiting for ${label}`);
          }
        }
        await sleep(POLL_MS);
      }
    },
    text: textOf,
    async screenshot(surface = 'tab') {
      const image = await contentsOf(surface).capturePage();
      sink.images.push({ data: image.toPNG().toString('base64'), mimeType: 'image/png' });
      return image.getSize();
    },
    async errors(since) {
      return controlErrors(since);
    },
    async tabs() {
      return host().state().tabs;
    },
    async activeTab() {
      const state = host().state();
      return state.tabs.find((t) => t.id === state.activeId);
    },
  });
}
