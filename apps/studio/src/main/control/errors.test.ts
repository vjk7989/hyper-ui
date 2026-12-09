import { EventEmitter } from 'node:events';
import { afterAll, beforeAll, describe, expect, it, mock } from 'bun:test';

const realHost = await import('../tabs/host.js');
const realTabHost = realHost.tabHost;
let bandIds: number[] | undefined;
mock.module('../tabs/host.js', () => ({
  ...realHost,
  tabHost: () => (bandIds === undefined ? realTabHost() : { isBandContents: (id: number) => bandIds!.includes(id) }),
}));

const { controlErrors, installControlErrors, noteControlError } = await import('./errors.js');
const { captureError } = await import('../errors/index.js');

type Install = Parameters<typeof installControlErrors>[0];

const app = new EventEmitter();
let nextId = 1000;

function contents(type: string) {
  const emitter = Object.assign(new EventEmitter(), { id: nextId++, getType: () => type });
  app.emit('web-contents-created', {}, emitter);
  return emitter;
}

function latest(): number {
  return controlErrors().at(-1)?.seq ?? 0;
}

function after<T>(action: () => T) {
  const base = latest();
  action();
  return controlErrors(base);
}

beforeAll(() => {
  installControlErrors(app as unknown as Install);
});

afterAll(() => {
  bandIds = undefined;
});

describe('noteControlError ring', () => {
  it('stores an entry with seq and at, and keeps the input fields', () => {
    const before = Date.now();
    const [entry, ...rest] = after(() => noteControlError({ source: 'main', level: 'warning', message: 'hello', surface: 'other', url: 'u', line: 3 }));
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ source: 'main', level: 'warning', message: 'hello', surface: 'other', url: 'u', line: 3 });
    expect(entry!.at).toBeGreaterThanOrEqual(before);
    expect(entry!.at).toBeLessThanOrEqual(Date.now());
  });

  it('accepts an empty message', () => {
    const [entry] = after(() => noteControlError({ source: 'main', level: 'error', message: '' }));
    expect(entry!.message).toBe('');
  });

  it('seq is strictly increasing by one per entry', () => {
    const entries = after(() => {
      for (let i = 0; i < 5; i++) noteControlError({ source: 'main', level: 'error', message: `m${i}` });
    });
    expect(entries.map((e) => e.message)).toEqual(['m0', 'm1', 'm2', 'm3', 'm4']);
    for (let i = 1; i < entries.length; i++) expect(entries[i]!.seq).toBe(entries[i - 1]!.seq + 1);
  });

  it('501 entries keep the last 500, dropping the oldest, while seq keeps rising', () => {
    const base = latest();
    for (let i = 0; i < 501; i++) noteControlError({ source: 'main', level: 'error', message: `r${i}` });
    const all = controlErrors();
    expect(all).toHaveLength(500);
    expect(all[0]!.message).toBe('r1');
    expect(all[0]!.seq).toBe(base + 2);
    expect(all.at(-1)!.message).toBe('r500');
    expect(all.at(-1)!.seq).toBe(base + 501);
    noteControlError({ source: 'main', level: 'error', message: 'next' });
    const again = controlErrors();
    expect(again).toHaveLength(500);
    expect(again[0]!.message).toBe('r2');
    expect(again.at(-1)!.seq).toBe(base + 502);
  });

  it('exactly 500 entries after a full ring are all kept', () => {
    const base = latest();
    for (let i = 0; i < 500; i++) noteControlError({ source: 'main', level: 'error', message: `f${i}` });
    const all = controlErrors();
    expect(all).toHaveLength(500);
    expect(all[0]!.seq).toBe(base + 1);
    expect(all[0]!.message).toBe('f0');
  });

  it('caps a 10 KB message at 2048 characters', () => {
    const [entry] = after(() => noteControlError({ source: 'main', level: 'error', message: 'x'.repeat(10 * 1024) }));
    expect(entry!.message).toHaveLength(2048);
  });

  it('keeps a 2048-character message whole and trims 2049 to 2048', () => {
    const exact = 'a'.repeat(2047) + 'Z';
    const [kept, trimmed] = after(() => {
      noteControlError({ source: 'main', level: 'error', message: exact });
      noteControlError({ source: 'main', level: 'error', message: exact + 'Q' });
    });
    expect(kept!.message).toBe(exact);
    expect(trimmed!.message).toBe(exact);
  });
});

describe('controlErrors(since)', () => {
  it('since is exclusive and filters to newer entries', () => {
    const entries = after(() => {
      for (let i = 0; i < 3; i++) noteControlError({ source: 'main', level: 'error', message: `s${i}` });
    });
    const middle = entries[1]!.seq;
    expect(controlErrors(middle).map((e) => e.message)).toEqual(['s2']);
    expect(controlErrors(middle - 1).map((e) => e.message)).toEqual(['s1', 's2']);
  });

  it('since equal to or above the latest seq returns []', () => {
    noteControlError({ source: 'main', level: 'error', message: 'top' });
    const top = latest();
    expect(controlErrors(top)).toEqual([]);
    expect(controlErrors(top + 1)).toEqual([]);
    expect(controlErrors(Number.MAX_SAFE_INTEGER)).toEqual([]);
  });

  it('no argument, 0 and a negative since return the whole ring', () => {
    const all = controlErrors();
    expect(all.length).toBeGreaterThan(0);
    expect(controlErrors(0)).toEqual(all);
    expect(controlErrors(-5)).toEqual(all);
  });

  it('returns a copy that callers cannot use to mutate the ring', () => {
    const first = controlErrors();
    first.length = 0;
    expect(controlErrors().length).toBeGreaterThan(0);
  });
});

describe('installControlErrors', () => {
  it('a second install, on the same or another app, adds no listener', () => {
    const other = new EventEmitter();
    installControlErrors(app as unknown as Install);
    installControlErrors(other as unknown as Install);
    expect(app.listenerCount('web-contents-created')).toBe(1);
    expect(other.listenerCount('web-contents-created')).toBe(0);
    const view = contents('window');
    expect(view.listenerCount('console-message')).toBe(1);
    expect(view.listenerCount('render-process-gone')).toBe(1);
  });

  it('keeps console warning and error and ignores info, log, debug and verbose', () => {
    const view = contents('window');
    const entries = after(() => {
      for (const level of ['info', 'log', 'debug', 'verbose', 'warning', 'error']) {
        view.emit('console-message', { level, message: `c-${level}`, lineNumber: 7, sourceId: 'http://localhost:3000/app.js' });
      }
    });
    expect(entries.map((e) => [e.level, e.message])).toEqual([['warning', 'c-warning'], ['error', 'c-error']]);
    expect(entries[1]).toMatchObject({ source: 'console', url: 'http://localhost:3000/app.js', line: 7, surface: 'tab' });
  });

  it('caps a long console message', () => {
    const view = contents('window');
    const [entry] = after(() => view.emit('console-message', { level: 'error', message: 'y'.repeat(10 * 1024), lineNumber: 1, sourceId: 's' }));
    expect(entry!.message).toHaveLength(2048);
  });

  it('notes render-process-gone with the reason as an error', () => {
    const view = contents('window');
    const [entry, ...rest] = after(() => view.emit('render-process-gone', {}, { reason: 'crashed', exitCode: 1 }));
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({ source: 'renderer-gone', level: 'error', message: 'render process gone: crashed', surface: 'tab' });
  });

  it('classifies band contents as chrome, window and webview as tab, anything else as other', () => {
    const band = contents('window');
    const webview = contents('webview');
    const page = contents('window');
    const background = contents('backgroundPage');
    bandIds = [band.id];
    try {
      const entries = after(() => {
        for (const view of [band, webview, page, background]) view.emit('console-message', { level: 'error', message: 'x', lineNumber: 0, sourceId: '' });
      });
      expect(entries.map((e) => e.surface)).toEqual(['chrome', 'tab', 'tab', 'other']);
      const [gone] = after(() => band.emit('render-process-gone', {}, { reason: 'oom' }));
      expect(gone!.surface).toBe('chrome');
    } finally {
      bandIds = undefined;
    }
  });

  it('reads the surface at event time, not at creation time', () => {
    const view = contents('window');
    bandIds = [view.id];
    try {
      const [entry] = after(() => view.emit('console-message', { level: 'warning', message: 'late', lineNumber: 0, sourceId: '' }));
      expect(entry!.surface).toBe('chrome');
    } finally {
      bandIds = undefined;
    }
  });

  it('feeds every captureError owner into the ring as a main error', () => {
    const entries = after(() => {
      for (const owner of ['ours', 'environment', 'user_app', 'expected'] as const) captureError(new Error(`from ${owner}`), { owner, subsystem: 'control-test' });
    });
    expect(entries.map((e) => [e.source, e.level, e.message])).toEqual([
      ['main', 'error', 'from ours'],
      ['main', 'error', 'from environment'],
      ['main', 'error', 'from user_app'],
      ['main', 'error', 'from expected'],
    ]);
    expect(entries[0]).not.toHaveProperty('surface');
  });

  it('a repeated install still records one entry per captured error', () => {
    installControlErrors(app as unknown as Install);
    installControlErrors(new EventEmitter() as unknown as Install);
    const entries = after(() => captureError(new Error('once'), { owner: 'expected', subsystem: 'control-test' }));
    expect(entries.map((e) => e.message)).toEqual(['once']);
  });

  it('main errors arrive scrubbed, with no POSIX or Windows path', () => {
    const entries = after(() => {
      captureError(new TypeError('cannot open /Users/wren/repo/.env'), { owner: 'ours', subsystem: 'control-test' });
      captureError('boom at C:\\Users\\wren\\secret\\file.ts', { owner: 'ours', subsystem: 'control-test' });
    });
    expect(entries).toHaveLength(2);
    const text = JSON.stringify(entries);
    expect(text).not.toContain('/Users/');
    expect(text).not.toContain('wren');
    expect(text).not.toContain('secret');
    expect(entries[0]!.message).toBe('cannot open <path>');
  });

  it('caps a long captured error message', () => {
    const [entry] = after(() => captureError({ type: 'Error', value: 'z'.repeat(10 * 1024) }, { owner: 'expected', subsystem: 'control-test' }));
    expect(entry!.message).toHaveLength(2048);
  });

  it('with no tab host, a window is a tab', () => {
    const view = contents('window');
    const [entry] = after(() => view.emit('console-message', { level: 'error', message: 'nohost', lineNumber: 0, sourceId: '' }));
    expect(entry!.surface).toBe('tab');
  });
});
