import { describe, expect, it } from 'bun:test';
import { UI_DECLARATION } from './contract.js';
import { runScript } from './run.js';
import type { Ui } from './ui.js';

function stubUi(calls: unknown[] = []): Readonly<Ui> {
  const record =
    (name: string, value: unknown = undefined) =>
    async (...args: unknown[]) => {
      calls.push([name, ...args]);
      return value;
    };
  const methods: { [K in keyof Ui]: Ui[K] } = {
    snapshot: record('snapshot', { elements: [] }) as Ui['snapshot'],
    click: record('click') as Ui['click'],
    type: record('type') as Ui['type'],
    press: record('press') as Ui['press'],
    waitFor: record('waitFor') as Ui['waitFor'],
    text: record('text', 'hello') as Ui['text'],
    screenshot: record('screenshot', { width: 1, height: 2 }) as Ui['screenshot'],
    errors: record('errors', []) as Ui['errors'],
    tabs: record('tabs', [{ id: 'a' }]) as Ui['tabs'],
    activeTab: record('activeTab', { id: 'a' }) as Ui['activeTab'],
  };
  return Object.freeze(methods);
}

describe('runScript', () => {
  it('returns the value and the logs', async () => {
    const out = await runScript('console.log("a", 1, { b: 2 }); return 41 + 1', stubUi());
    expect(out).toEqual({ ok: true, result: 42, logs: ['a 1 {"b":2}'] });
  });

  it('captures every console level in order', async () => {
    const out = await runScript('console.log("l"); console.info("i"); console.warn("w"); console.error("e"); console.debug("d")', stubUi());
    expect(out.logs).toEqual(['l', 'i', 'w', 'e', 'd']);
  });

  it('awaits ui calls and passes their results through', async () => {
    const calls: unknown[] = [];
    const out = await runScript('await ui.click({ text: "Save" }); return await ui.text("#t")', stubUi(calls));
    expect(out).toEqual({ ok: true, result: 'hello', logs: [] });
    expect(calls).toEqual([
      ['click', { text: 'Save' }],
      ['text', '#t'],
    ]);
  });

  it('returns null for undefined and for no return', async () => {
    expect(await runScript('return undefined', stubUi())).toEqual({ ok: true, result: null, logs: [] });
    expect(await runScript('1 + 1', stubUi())).toEqual({ ok: true, result: null, logs: [] });
    expect(await runScript('', stubUi())).toEqual({ ok: true, result: null, logs: [] });
  });

  it('returns a JSON copy of plain results', async () => {
    const out = await runScript('return { a: [1, "x", null], u: undefined, d: new Date(0) }', stubUi());
    expect(out).toEqual({ ok: true, result: { a: [1, 'x', null], d: '1970-01-01T00:00:00.000Z' }, logs: [] });
  });

  it('turns results JSON cannot hold into strings', async () => {
    expect((await runScript('const o = {}; o.self = o; return o', stubUi())) as unknown).toEqual({ ok: true, result: '[object Object]', logs: [] });
    expect(await runScript('return 10n', stubUi())).toEqual({ ok: true, result: '10', logs: [] });
    const fn = await runScript('return function named() { return 1 }', stubUi());
    expect(fn.ok && fn.result).toBe('function named() { return 1 }');
    const sym = await runScript('return Symbol("s")', stubUi());
    expect(sym.ok && sym.result).toBe('Symbol(s)');
  });

  it('logs values JSON cannot hold without failing', async () => {
    const out = await runScript('const o = {}; o.self = o; console.log(o, 5n, undefined); return 1', stubUi());
    expect(out).toEqual({ ok: true, result: 1, logs: ['[object Object] 5 undefined'] });
  });

  it('reports a thrown string, error, object with message and other values', async () => {
    expect(await runScript('throw "x"', stubUi())).toEqual({ ok: false, error: 'x', logs: [] });
    expect(await runScript('throw new Error("boom")', stubUi())).toEqual({ ok: false, error: 'boom', logs: [] });
    expect(await runScript('throw { message: "plain" }', stubUi())).toEqual({ ok: false, error: 'plain', logs: [] });
    expect(await runScript('throw 42', stubUi())).toEqual({ ok: false, error: '42', logs: [] });
    expect(await runScript('throw null', stubUi())).toEqual({ ok: false, error: 'null', logs: [] });
    expect(await runScript('throw undefined', stubUi())).toEqual({ ok: false, error: 'undefined', logs: [] });
    expect(await runScript('throw { message: 3 }', stubUi())).toEqual({ ok: false, error: '[object Object]', logs: [] });
  });

  it('reports an async rejection', async () => {
    const out = await runScript('await Promise.resolve(); throw new TypeError("late")', stubUi());
    expect(out).toEqual({ ok: false, error: 'late', logs: [] });
  });

  it('keeps the logs written before a failure', async () => {
    expect(await runScript('console.log("before"); throw "x"', stubUi())).toEqual({ ok: false, error: 'x', logs: ['before'] });
  });

  it('reports a syntax error as a failure', async () => {
    const out = await runScript('return (', stubUi());
    expect(out.ok).toBe(false);
    expect(out.ok ? '' : out.error).toBeString();
  });

  it('accepts a script ending in a line comment', async () => {
    expect(await runScript('return 3 // done', stubUi())).toEqual({ ok: true, result: 3, logs: [] });
  });
});

describe('the script context', () => {
  it('has only ui and console as own globals', async () => {
    const out = await runScript('return Object.keys(globalThis).sort()', stubUi());
    expect(out).toEqual({ ok: true, result: ['console', 'ui'], logs: [] });
  });

  it('has no require, process, fetch, Buffer or module', async () => {
    const out = await runScript('return [typeof require, typeof process, typeof fetch, typeof Buffer, typeof module, typeof setTimeout]', stubUi());
    expect(out).toEqual({ ok: true, result: ['undefined', 'undefined', 'undefined', 'undefined', 'undefined', 'undefined'], logs: [] });
  });

  it('reports a reference to process as an error', async () => {
    const out = await runScript('return process.env', stubUi());
    expect(out.ok).toBe(false);
    expect(out.ok ? '' : out.error).toContain('process');
  });

  it('cannot replace a ui method', async () => {
    const calls: unknown[] = [];
    const ui = stubUi(calls);
    const out = await runScript('ui.click = 1; ui.extra = 2; return [typeof ui.click, typeof ui.extra]', ui);
    expect(out).toEqual({ ok: true, result: ['function', 'undefined'], logs: [] });
    await ui.click('#a');
    expect(calls).toEqual([['click', '#a']]);
  });

  it('throws on replacing a ui method in strict mode', async () => {
    const out = await runScript('"use strict"; ui.click = 1', stubUi());
    expect(out.ok).toBe(false);
  });

  it('does not share globals between runs', async () => {
    await runScript('globalThis.leak = 1', stubUi());
    expect(await runScript('return typeof leak', stubUi())).toEqual({ ok: true, result: 'undefined', logs: [] });
  });
});

describe('the time budget', () => {
  it('cuts a sync loop', async () => {
    const started = Date.now();
    const out = await runScript('while (true) {}', stubUi(), { timeoutMs: 200 });
    expect(out).toEqual({ ok: false, error: 'timed out after 200 ms', logs: [] });
    expect(Date.now() - started).toBeLessThan(3000);
  });

  it('cuts a promise that never resolves', async () => {
    const started = Date.now();
    const out = await runScript('console.log("waiting"); await new Promise(() => {})', stubUi(), { timeoutMs: 150 });
    expect(out).toEqual({ ok: false, error: 'timed out after 150 ms', logs: ['waiting'] });
    expect(Date.now() - started).toBeGreaterThanOrEqual(140);
  });

  it('cuts a ui call that never settles', async () => {
    const ui = { ...stubUi(), waitFor: () => new Promise<void>(() => {}) } as Readonly<Ui>;
    const out = await runScript('await ui.waitFor(1)', Object.freeze(ui), { timeoutMs: 100 });
    expect(out).toEqual({ ok: false, error: 'timed out after 100 ms', logs: [] });
  });

  it('lets work that finishes inside the budget succeed', async () => {
    const ui = { ...stubUi(), text: () => new Promise<string>((r) => setTimeout(() => r('late'), 30)) } as Readonly<Ui>;
    expect(await runScript('return await ui.text()', Object.freeze(ui), { timeoutMs: 1000 })).toEqual({ ok: true, result: 'late', logs: [] });
  });

  it('runs with the default budget when none is given', async () => {
    const out = await runScript('return 1', stubUi());
    expect(out.ok).toBe(true);
  });
});

describe('log caps', () => {
  it('keeps 200 lines whole', async () => {
    const out = await runScript('for (let i = 0; i < 200; i++) console.log(i)', stubUi());
    expect(out.logs).toHaveLength(200);
    expect(out.logs.at(-1)).toBe('199');
  });

  it('truncates the 201st line with a final marker', async () => {
    const out = await runScript('for (let i = 0; i < 201; i++) console.log(i)', stubUi());
    expect(out.logs).toHaveLength(201);
    expect(out.logs[199]).toBe('199');
    expect(out.logs.at(-1)).toBe('…truncated');
  });

  it('truncates 10k lines and still returns the result', async () => {
    const out = await runScript('for (let i = 0; i < 10000; i++) console.log("line", i); return "done"', stubUi());
    expect(out.ok && out.result).toBe('done');
    expect(out.logs).toHaveLength(201);
    expect(out.logs.filter((l) => l === '…truncated')).toHaveLength(1);
    expect(out.logs.at(-1)).toBe('…truncated');
  });

  it('keeps exactly 64 KB and truncates one character past it', async () => {
    const at = await runScript('console.log("a".repeat(32768)); console.log("b".repeat(32768))', stubUi());
    expect(at.logs.map((l) => l.length)).toEqual([32768, 32768]);
    const over = await runScript('console.log("a".repeat(32768)); console.log("b".repeat(32769))', stubUi());
    expect(over.logs).toEqual(['a'.repeat(32768), '…truncated']);
  });

  it('truncates a single line over 64 KB', async () => {
    const out = await runScript('console.log("x".repeat(70000)); console.log("after")', stubUi());
    expect(out.logs).toEqual(['…truncated']);
  });
});

describe('UI_DECLARATION', () => {
  it('names every method of Ui and no others', () => {
    const stub: Record<keyof Ui, true> = {
      snapshot: true,
      click: true,
      type: true,
      press: true,
      waitFor: true,
      text: true,
      screenshot: true,
      errors: true,
      tabs: true,
      activeTab: true,
    };
    const block = /declare const ui: \{([\s\S]*?)\n\};/.exec(UI_DECLARATION)?.[1] ?? '';
    const declared = [...block.matchAll(/^\s+(\w+)\(/gm)].map((m) => m[1]);
    expect(declared.sort()).toEqual(Object.keys(stub).sort());
  });

  it('declares the Target and Surface types it uses', () => {
    expect(UI_DECLARATION).toContain('type Target = string | { text: string };');
    expect(UI_DECLARATION).toContain(`type Surface = 'chrome' | 'tab';`);
  });
});
