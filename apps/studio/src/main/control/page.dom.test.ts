import { afterEach, describe, expect, it } from 'bun:test';
import { Window } from 'happy-dom';
import { resolveScript, snapshotScript, textScript, type Target } from './page.js';

type Snap = {
  title: string;
  url: string;
  elements: { ref: string; role: string; name: string; testId?: string; text: string; enabled: boolean; checked?: boolean; rect: { x: number; y: number; width: number; height: number } }[];
};

const opened: Window[] = [];
afterEach(async () => {
  for (const w of opened.splice(0)) await w.happyDOM.close();
});

function page(body: string, title = '') {
  const window = new Window({ url: 'http://localhost:3000/app' }) as unknown as Window & Record<string, any>;
  window.document.title = title;
  window.document.body.innerHTML = body;
  const scrolled: unknown[] = [];
  window['HTMLElement'].prototype.getBoundingClientRect = function (this: { getAttribute(n: string): string | null }) {
    const own = this.getAttribute('data-rect');
    const [left, top, width, height] = own ? own.split(',').map(Number) : [10, 20, 100, 40];
    return { left, top, width, height } as never;
  };
  window['HTMLElement'].prototype.scrollIntoView = function (this: unknown, opts: unknown) {
    scrolled.push({ el: this, opts });
  };
  opened.push(window);
  return { w: window, scrolled };
}

const snap = (w: Window, prefix: 'c' | 't' = 't') => w.eval(snapshotScript(prefix)) as Snap;
const resolve = (w: Window, target: Target) => w.eval(resolveScript(target)) as { x: number; y: number } | { error: string };
const names = (s: Snap) => s.elements.map((e) => e.name);

describe('snapshotScript', () => {
  it('reports title, url and the full element shape', () => {
    const { w } = page('<button data-testid="save-btn" data-rect="4,6,50,10">Save</button>', 'Home');
    const s = snap(w);
    expect(s.title).toBe('Home');
    expect(s.url).toBe('http://localhost:3000/app');
    expect(s.elements).toEqual([
      { ref: 't1', role: 'button', name: 'Save', testId: 'save-btn', text: 'Save', enabled: true, rect: { x: 4, y: 6, width: 50, height: 10 } },
    ]);
  });

  it('lists every interactive kind with its role', () => {
    const { w } = page(
      '<button>b</button><a href="/x">a</a><a>no href</a><input type="text" aria-label="i"><textarea aria-label="ta"></textarea><select aria-label="s"></select>' +
        '<div role="button">rb</div><div role="link">rl</div><div role="menuitem">mi</div><div role="tab">tb</div><div role="option">op</div>' +
        '<div data-testid="clicky" onclick="1">dc</div><div data-testid="focusy" tabindex="0">df</div><div data-testid="plain">dp</div>',
    );
    const s = snap(w);
    expect(s.elements.map((e) => [e.name, e.role])).toEqual([
      ['b', 'button'],
      ['a', 'link'],
      ['i', 'textbox'],
      ['ta', 'textbox'],
      ['s', 'combobox'],
      ['rb', 'button'],
      ['rl', 'link'],
      ['mi', 'menuitem'],
      ['tb', 'tab'],
      ['op', 'option'],
      ['dc', 'generic'],
      ['df', 'generic'],
    ]);
  });

  it('skips display:none, visibility:hidden, zero-size and aria-hidden elements', () => {
    const { w } = page(
      '<button style="display:none">none</button><button style="visibility:hidden">invisible</button>' +
        '<button data-rect="0,0,0,40">zero-width</button><button data-rect="0,0,40,0">zero-height</button>' +
        '<button aria-hidden="true">self-hidden</button><div aria-hidden="true"><button>inside-hidden</button></div>' +
        '<button aria-hidden="false">shown</button>',
    );
    expect(names(snap(w))).toEqual(['shown']);
  });

  it('marks disabled and aria-disabled controls enabled:false', () => {
    const { w } = page('<button disabled>off</button><div role="button" aria-disabled="true">soft</div><button>on</button>');
    expect(snap(w).elements.map((e) => [e.name, e.enabled])).toEqual([
      ['off', false],
      ['soft', false],
      ['on', true],
    ]);
  });

  it('reports checked for checkboxes, radios and switches, and omits it elsewhere', () => {
    const { w } = page(
      '<input type="checkbox" aria-label="box-on" checked><input type="checkbox" aria-label="box-off"><input type="radio" aria-label="radio-on" checked>' +
        '<button role="switch" aria-checked="true">sw-on</button><div role="switch" aria-checked="false">sw-off</div><div role="checkbox" aria-checked="true">div-box</div>' +
        '<button>plain</button>',
    );
    const got = Object.fromEntries(snap(w).elements.map((e) => [e.name, e.checked]));
    expect(got).toEqual({ 'box-on': true, 'box-off': false, 'radio-on': true, 'sw-on': true, 'sw-off': false, 'div-box': true, plain: undefined });
    expect('checked' in snap(w).elements.find((e) => e.name === 'plain')!).toBe(false);
  });

  it('names by aria-label, then aria-labelledby, then label, then text', () => {
    const { w } = page(
      '<span id="l1">From</span><span id="l2">labelledby</span>' +
        '<button aria-label="  Aria  " aria-labelledby="l1">text</button>' +
        '<button aria-label="   " aria-labelledby="l1 l2">text</button>' +
        '<label for="f">From label</label><input id="f">' +
        '<button>  spaced\n\n  out   text </button>',
    );
    expect(names(snap(w))).toEqual(['Aria', 'From labelledby', 'From label', 'spaced out text']);
  });

  it('clips names and text to 120 characters', () => {
    const long = 'x'.repeat(300);
    const { w } = page(`<button>${long}</button>`);
    const [el] = snap(w).elements;
    expect(el!.name).toHaveLength(120);
    expect(el!.text).toHaveLength(120);
  });

  it('lists a cursor:pointer element that is not inside a listed control, once', () => {
    const { w } = page(
      '<div style="cursor:pointer" id="card"><span style="cursor:pointer">Card</span></div>' +
        '<button style="cursor:pointer"><span style="cursor:pointer">Inside button</span></button>' +
        '<div style="cursor:pointer;display:none">Hidden card</div>' +
        '<p>Plain text</p>',
    );
    expect(names(snap(w))).toEqual(['Inside button', 'Card']);
    expect(snap(w).elements.map((e) => e.role)).toEqual(['button', 'generic']);
  });

  it('lists a pointer child whose pointer parent is hidden by size', () => {
    const { w } = page('<div style="cursor:pointer" data-rect="0,0,0,0"><span style="cursor:pointer">Child</span></div>');
    expect(names(snap(w))).toEqual(['Child']);
  });

  it('does not list a control twice when it is nested in another control', () => {
    const { w } = page('<a href="/x"><button>Nested</button></a>');
    expect(snap(w).elements).toHaveLength(1);
  });

  it('restamps on each snapshot, so an old ref no longer resolves after the DOM changes', () => {
    const { w } = page('<button id="a">A</button><button id="b">B</button>');
    snap(w);
    expect(w.document.getElementById('b')!.getAttribute('data-hyperui-ref')).toBe('t2');
    w.document.getElementById('a')!.remove();
    snap(w);
    expect(w.document.getElementById('b')!.getAttribute('data-hyperui-ref')).toBe('t1');
    expect(w.document.querySelectorAll('[data-hyperui-ref]')).toHaveLength(1);
    expect(resolve(w, 't2')).toHaveProperty('error');
  });

  it('clears only its own surface prefix', () => {
    const { w } = page('<button id="a">A</button>');
    w.document.body.insertAdjacentHTML('beforeend', '<span data-hyperui-ref="c9">chrome stamp</span>');
    snap(w, 't');
    expect(w.document.querySelector('[data-hyperui-ref="c9"]')).not.toBeNull();
    snap(w, 'c');
    expect(w.document.querySelector('[data-hyperui-ref="c9"]')).toBeNull();
    expect(w.document.getElementById('a')!.getAttribute('data-hyperui-ref')).toBe('c1');
  });

  it('returns an empty list for an empty page', () => {
    const { w } = page('');
    expect(snap(w).elements).toEqual([]);
  });
});

describe('resolveScript', () => {
  it('scrolls the element to the centre and returns its centre in CSS px', () => {
    const { w, scrolled } = page('<button data-rect="11,21,30,11">Go</button>');
    expect(resolve(w, 'button')).toEqual({ x: 26, y: 27 });
    expect(scrolled).toHaveLength(1);
    expect((scrolled[0] as { opts: unknown }).opts).toEqual({ block: 'center' });
  });

  it('resolves a ref only by its stamp', () => {
    const { w } = page('<button data-rect="0,0,10,10">A</button><button data-rect="100,0,10,10">B</button>');
    snap(w, 'c');
    expect(resolve(w, 'c2')).toEqual({ x: 105, y: 5 });
    expect(resolve(w, 't2')).toHaveProperty('error');
  });

  it('returns an error for no match without scrolling', () => {
    const { w, scrolled } = page('<button>A</button>');
    const out = resolve(w, '#missing') as { error: string };
    expect(out.error).toStartWith('no element matches');
    expect(scrolled).toHaveLength(0);
  });

  it('returns an error, not a throw, for an invalid selector', () => {
    const { w } = page('<button>A</button>');
    for (const bad of ['###', 'button[', '>>']) {
      const out = resolve(w, bad) as { error: string };
      expect(out.error).toStartWith('invalid selector');
    }
  });

  it('keeps a hostile target as data', () => {
    const { w } = page('<button>A</button>');
    const out = resolve(w, '"); throw new Error("escaped"); ("') as { error: string };
    expect(out.error).toBeString();
    expect(resolve(w, { text: '</script>"\'`${x}' })).toHaveProperty('error');
  });

  it('prefers an exact case-insensitive name over a contains match', () => {
    const { w } = page('<button data-rect="0,0,10,10">Save all</button><button data-rect="200,0,10,10">SAVE</button>');
    expect(resolve(w, { text: 'save' })).toEqual({ x: 205, y: 5 });
    expect(resolve(w, { text: '  Save  ' })).toEqual({ x: 205, y: 5 });
  });

  it('falls back to a contains match', () => {
    const { w } = page('<button data-rect="0,0,10,10">Open settings now</button>');
    expect(resolve(w, { text: 'settings' })).toEqual({ x: 5, y: 5 });
  });

  it('takes the first of two exact matches', () => {
    const { w } = page('<button data-rect="0,0,10,10">Same</button><button data-rect="300,0,10,10">Same</button>');
    expect(resolve(w, { text: 'same' })).toEqual({ x: 5, y: 5 });
  });

  it('takes the innermost element, not the wrapper sharing its text', () => {
    const { w } = page('<div data-rect="0,0,500,500"><button data-rect="40,40,20,20">Inner</button></div>');
    expect(resolve(w, { text: 'inner' })).toEqual({ x: 50, y: 50 });
  });

  it('skips hidden elements when matching text', () => {
    const { w } = page('<button style="display:none">Ghost</button>');
    expect(resolve(w, { text: 'ghost' })).toHaveProperty('error');
  });

  it('returns an error for an empty text target', () => {
    const { w } = page('<button>Save</button>');
    expect(resolve(w, { text: '' })).toHaveProperty('error');
    expect(resolve(w, { text: '   ' })).toHaveProperty('error');
  });
});

describe('textScript', () => {
  it('returns the body text with no target', () => {
    const { w } = page('<p>Hello</p><button>World</button>');
    const out = w.eval(textScript()) as { text: string };
    expect(out.text).toContain('Hello');
    expect(out.text).toContain('World');
  });

  it('returns the target text by selector and by text', () => {
    const { w } = page('<p id="p">Hello</p><button>World</button>');
    expect(w.eval(textScript('#p'))).toEqual({ text: 'Hello' });
    expect(w.eval(textScript({ text: 'world' }))).toEqual({ text: 'World' });
  });

  it('returns an error for no match and for an invalid selector', () => {
    const { w } = page('<p>Hello</p>');
    expect((w.eval(textScript('#none')) as { error: string }).error).toStartWith('no element matches');
    expect((w.eval(textScript('p[')) as { error: string }).error).toStartWith('invalid selector');
  });
});
