import { afterEach, expect, it } from 'bun:test';
import { Window } from 'happy-dom';
import { resolveScript, snapshotScript, textScript } from './page.js';

const opened: Window[] = [];
afterEach(async () => {
  for (const w of opened.splice(0)) await w.happyDOM.close();
});

function page(body: string) {
  const window = new Window({ url: 'http://localhost:3000/' }) as unknown as Window & Record<string, any>;
  window.document.body.innerHTML = body;
  window['HTMLElement'].prototype.getBoundingClientRect = () => ({ left: 10, top: 20, width: 100, height: 40 }) as never;
  window['HTMLElement'].prototype.scrollIntoView = () => {};
  opened.push(window);
  return window;
}

it('snapshots controls and resolves by ref and text', () => {
  const w = page('<button id="b">Save</button><div style="cursor:pointer"><span>Go</span></div><button aria-hidden="true">no</button>');
  const snap = w.eval(snapshotScript('t')) as { elements: { ref: string; name: string }[] };
  expect(snap.elements.map((e) => e.name)).toEqual(['Save', 'Go']);
  expect(w.eval(resolveScript('t1'))).toEqual({ x: 60, y: 40 });
  expect(w.eval(resolveScript({ text: 'save' }))).toEqual({ x: 60, y: 40 });
  expect(w.eval(resolveScript('###'))).toHaveProperty('error');
});

it('builds self-contained expression strings for executeJavaScript', () => {
  for (const script of [snapshotScript('c'), snapshotScript('t'), resolveScript('#a'), resolveScript({ text: 'x' }), textScript(), textScript('t1')]) {
    expect(script).toBeString();
    expect(script.startsWith('(() => {')).toBe(true);
    expect(script.endsWith('})()')).toBe(true);
    expect(() => new Function(`return ${script}`)).not.toThrow();
  }
});

it('stamps and clears only the prefix it is given', () => {
  expect(snapshotScript('c')).toContain(`[data-hyperui-ref^="c"]`);
  expect(snapshotScript('c')).not.toContain(`[data-hyperui-ref^="t"]`);
  expect(snapshotScript('t')).toContain(`const ref = 't' +`);
});

it('embeds targets as JSON so quotes cannot break out of the script', () => {
  const hostile = `"); globalThis.pwned = 1; ("`;
  expect(() => new Function(`return ${resolveScript(hostile)}`)).not.toThrow();
  expect(() => new Function(`return ${textScript({ text: hostile })}`)).not.toThrow();
  expect(resolveScript(hostile)).toContain(JSON.stringify(hostile));
});
