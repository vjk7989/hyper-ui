import { afterAll, beforeEach, describe, expect, it, mock } from 'bun:test';

type Answer = unknown | ((script: string) => unknown);
type Fake = {
  name: string;
  destroyed: boolean;
  zoom: number;
  answers: Answer[];
  fallback: Answer;
  scripts: string[];
  events: unknown[];
  inserted: string[];
  captures: number;
  isDestroyed(): boolean;
  getZoomFactor(): number;
  executeJavaScript(script: string): Promise<unknown>;
  sendInputEvent(e: unknown): void;
  insertText(text: string): Promise<void>;
  capturePage(): Promise<{ toPNG(): Buffer; getSize(): { width: number; height: number } }>;
};

function fake(name: string, zoom = 1): Fake {
  return {
    name,
    destroyed: false,
    zoom,
    answers: [],
    fallback: { x: 40, y: 20 },
    scripts: [],
    events: [],
    inserted: [],
    captures: 0,
    isDestroyed() {
      return this.destroyed;
    },
    getZoomFactor() {
      return this.zoom;
    },
    async executeJavaScript(script) {
      this.scripts.push(script);
      const next = this.answers.length ? this.answers.shift() : this.fallback;
      return typeof next === 'function' ? (next as (s: string) => unknown)(script) : next;
    },
    sendInputEvent(e) {
      this.events.push(e);
    },
    async insertText(text) {
      this.inserted.push(text);
      this.events.push({ inserted: text });
    },
    async capturePage() {
      this.captures += 1;
      const n = this.captures;
      return { toPNG: () => Buffer.from(`${name}-png-${n}`), getSize: () => ({ width: 800 + n, height: 600 }) };
    },
  };
}

const world: {
  active: boolean;
  host: boolean;
  chrome: Fake | undefined;
  tab: Fake | undefined;
  state: { tabs: { id: string }[]; activeId: string | undefined };
  errorCalls: unknown[];
} = { active: false, host: true, chrome: undefined, tab: undefined, state: { tabs: [], activeId: undefined }, errorCalls: [] };

const realHost = await import('../tabs/host.js');
const realTabHost = realHost.tabHost;
const realErrors = await import('./errors.js');
const realControlErrors = realErrors.controlErrors;

mock.module('../tabs/host.js', () => ({
  ...realHost,
  tabHost: (() =>
    !world.active
      ? realTabHost()
      : world.host
      ? {
          get chromeContents() {
            return world.chrome;
          },
          activeContents: () => world.tab,
          state: () => world.state,
        }
      : undefined) as never,
}));

mock.module('./errors.js', () => ({
  ...realErrors,
  controlErrors: (since?: number) => {
    if (!world.active) return realControlErrors(since);
    world.errorCalls.push(since);
    return [{ seq: 7, at: 1, source: 'main', level: 'error', message: 'boom' }] as never;
  },
}));

const { createUi } = await import('./ui.js');

afterAll(() => {
  world.active = false;
});

const NO_MATCH = { error: 'no element matches "x"' };
const INVALID = { error: 'invalid selector "x"' };

let chrome: Fake;
let tab: Fake;
beforeEach(() => {
  chrome = fake('chrome');
  tab = fake('tab', 1.25);
  world.active = true;
  world.host = true;
  world.chrome = chrome;
  world.tab = tab;
  world.state = { tabs: [{ id: 'a' }, { id: 'b' }], activeId: 'a' };
  world.errorCalls = [];
});

const mouse = (x: number, y: number) => [
  { type: 'mouseMove', x, y },
  { type: 'mouseDown', x, y, button: 'left', clickCount: 1 },
  { type: 'mouseUp', x, y, button: 'left', clickCount: 1 },
];

it('clicks at the zoom-scaled centre and reports the active tab', async () => {
  const ui = createUi({ images: [] });
  await ui.click('t1');
  expect(tab.events).toEqual(mouse(50, 25));
  expect((await ui.activeTab())?.id).toBe('a');
});

describe('surfaces and readiness', () => {
  it('throws app not ready when there is no tab host', async () => {
    world.host = false;
    const ui = createUi({ images: [] });
    await expect(ui.snapshot()).rejects.toThrow('app not ready');
    await expect(ui.click('#a')).rejects.toThrow('app not ready');
    await expect(ui.click('c1')).rejects.toThrow('app not ready');
    await expect(ui.text()).rejects.toThrow('app not ready');
    await expect(ui.press('a')).rejects.toThrow('app not ready');
    await expect(ui.screenshot()).rejects.toThrow('app not ready');
    await expect(ui.tabs()).rejects.toThrow('app not ready');
    await expect(ui.activeTab()).rejects.toThrow('app not ready');
  });

  it('throws app not ready when the chrome is missing or destroyed', async () => {
    const ui = createUi({ images: [] });
    world.chrome = undefined;
    await expect(ui.snapshot('chrome')).rejects.toThrow('app not ready');
    world.chrome = chrome;
    chrome.destroyed = true;
    await expect(ui.click('c1')).rejects.toThrow('app not ready');
    await expect(ui.screenshot('chrome')).rejects.toThrow('app not ready');
  });

  it('throws no active tab when the tab is missing or destroyed', async () => {
    const ui = createUi({ images: [] });
    world.tab = undefined;
    await expect(ui.snapshot('tab')).rejects.toThrow('no active tab');
    await expect(ui.click('t1')).rejects.toThrow('no active tab');
    await expect(ui.press('Enter')).rejects.toThrow('no active tab');
    await expect(ui.screenshot()).rejects.toThrow('no active tab');
    await expect(ui.text()).rejects.toThrow('no active tab');
    world.tab = tab;
    tab.destroyed = true;
    await expect(ui.snapshot('tab')).rejects.toThrow('no active tab');
    await expect(ui.click('t3')).rejects.toThrow('no active tab');
    expect(tab.scripts).toEqual([]);
  });

  it('snapshots both surfaces by default with their own prefixes', async () => {
    chrome.fallback = (s: string) => ({ who: 'chrome', c: s.includes(`[data-hyperui-ref^="c"]`) });
    tab.fallback = (s: string) => ({ who: 'tab', t: s.includes(`[data-hyperui-ref^="t"]`) });
    const ui = createUi({ images: [] });
    expect(await ui.snapshot()).toEqual({ chrome: { who: 'chrome', c: true }, tab: { who: 'tab', t: true } });
    expect(await ui.snapshot('chrome')).toEqual({ who: 'chrome', c: true });
    expect(await ui.snapshot('tab')).toEqual({ who: 'tab', t: true });
  });
});

describe('target routing', () => {
  it('looks up a c ref in the chrome only, even when the chrome has no match', async () => {
    chrome.answers = [NO_MATCH];
    const ui = createUi({ images: [] });
    await expect(ui.click('c3')).rejects.toThrow('no element matches');
    expect(tab.scripts).toEqual([]);
    await ui.click('c3');
    expect(chrome.events).toEqual(mouse(40, 20));
    expect(tab.scripts).toEqual([]);
    expect(tab.events).toEqual([]);
  });

  it('looks up a t ref in the active tab only, even when the tab has no match', async () => {
    tab.answers = [NO_MATCH];
    const ui = createUi({ images: [] });
    await expect(ui.click('t2')).rejects.toThrow('no element matches');
    expect(chrome.scripts).toEqual([]);
  });

  it('treats ref-like strings that are not refs as selectors', async () => {
    tab.answers = [NO_MATCH];
    const ui = createUi({ images: [] });
    await ui.click('c1x');
    expect(tab.scripts).toHaveLength(1);
    expect(chrome.scripts).toHaveLength(1);
  });

  it('tries a selector in the tab first, then the chrome on no match', async () => {
    tab.answers = [NO_MATCH];
    chrome.answers = [{ x: 10, y: 4 }];
    const ui = createUi({ images: [] });
    await ui.click('[data-testid=settings]');
    expect(tab.scripts).toHaveLength(1);
    expect(tab.events).toEqual([]);
    expect(chrome.events).toEqual(mouse(10, 4));
  });

  it('uses the tab and never the chrome when the tab matches', async () => {
    const ui = createUi({ images: [] });
    await ui.click({ text: 'Save' });
    expect(chrome.scripts).toEqual([]);
    expect(tab.events).toEqual(mouse(50, 25));
  });

  it('falls back to the chrome for a text target', async () => {
    tab.answers = [NO_MATCH];
    const ui = createUi({ images: [] });
    await ui.click({ text: 'Settings' });
    expect(chrome.events).toEqual(mouse(40, 20));
  });

  it('throws an invalid selector at once without trying the chrome', async () => {
    tab.answers = [INVALID];
    const ui = createUi({ images: [] });
    await expect(ui.click('button[')).rejects.toThrow('invalid selector');
    expect(chrome.scripts).toEqual([]);
  });

  it('reports the last no-match when neither surface matches', async () => {
    tab.answers = [{ error: 'no element matches "tab"' }];
    chrome.answers = [{ error: 'no element matches "chrome"' }];
    const ui = createUi({ images: [] });
    await expect(ui.click('#none')).rejects.toThrow('no element matches "chrome"');
  });

  it('goes straight to the chrome with no active tab', async () => {
    world.tab = undefined;
    const ui = createUi({ images: [] });
    await ui.click('#a');
    expect(chrome.events).toEqual(mouse(40, 20));
  });

  it('goes straight to the chrome when the active tab is destroyed', async () => {
    tab.destroyed = true;
    const ui = createUi({ images: [] });
    await ui.click({ text: 'Settings' });
    expect(tab.scripts).toEqual([]);
    expect(chrome.events).toEqual(mouse(40, 20));
  });

  it('routes text targets the same way', async () => {
    tab.answers = [NO_MATCH];
    chrome.answers = [{ text: 'from chrome' }];
    const ui = createUi({ images: [] });
    expect(await ui.text('#title')).toBe('from chrome');
    chrome.answers = [{ text: 'chrome ref' }];
    expect(await ui.text('c1')).toBe('chrome ref');
    tab.answers = [{ text: 'body' }];
    expect(await ui.text()).toBe('body');
    expect(chrome.scripts).toHaveLength(2);
  });
});

describe('input', () => {
  it('scales by the zoom factor and rounds', async () => {
    tab.zoom = 1.25;
    tab.answers = [{ x: 41, y: 3 }];
    const ui = createUi({ images: [] });
    await ui.click('t1');
    expect(tab.events).toEqual(mouse(51, 4));
  });

  it('uses the zoom of the surface that matched', async () => {
    chrome.zoom = 2;
    tab.answers = [NO_MATCH];
    chrome.answers = [{ x: 5, y: 6 }];
    const ui = createUi({ images: [] });
    await ui.click('#a');
    expect(chrome.events).toEqual(mouse(10, 12));
  });

  it('types by clicking the target, then inserting the text', async () => {
    const ui = createUi({ images: [] });
    await ui.type('t1', 'hello');
    expect(tab.events).toEqual([...mouse(50, 25), { inserted: 'hello' }]);
  });

  it('types into the chrome when the target is found there', async () => {
    tab.answers = [NO_MATCH];
    const ui = createUi({ images: [] });
    await ui.type('#search', '');
    expect(chrome.inserted).toEqual(['']);
    expect(tab.inserted).toEqual([]);
  });

  it('does not insert text when the click fails', async () => {
    tab.answers = [INVALID];
    const ui = createUi({ images: [] });
    await expect(ui.type('[', 'x')).rejects.toThrow('invalid selector');
    expect(tab.inserted).toEqual([]);
  });

  it('presses a printable key as keyDown, char, keyUp', async () => {
    const ui = createUi({ images: [] });
    await ui.press('a', ['shift']);
    expect(tab.events).toEqual([
      { type: 'keyDown', keyCode: 'a', modifiers: ['shift'] },
      { type: 'char', keyCode: 'a', modifiers: ['shift'] },
      { type: 'keyUp', keyCode: 'a', modifiers: ['shift'] },
    ]);
  });

  it('sends no char for a named key or a shortcut', async () => {
    const ui = createUi({ images: [] });
    await ui.press('Enter');
    await ui.press('s', ['meta']);
    await ui.press('c', ['control']);
    expect(tab.events.map((e) => (e as { type: string }).type)).toEqual(['keyDown', 'keyUp', 'keyDown', 'keyUp', 'keyDown', 'keyUp']);
    expect(tab.events[0]).toEqual({ type: 'keyDown', keyCode: 'Enter', modifiers: [] });
  });
});

describe('waitFor', () => {
  it('waits a number of milliseconds without looking anything up', async () => {
    const ui = createUi({ images: [] });
    const started = Date.now();
    await ui.waitFor(120);
    expect(Date.now() - started).toBeGreaterThanOrEqual(110);
    expect(tab.scripts).toEqual([]);
    expect(chrome.scripts).toEqual([]);
  });

  it('waits for zero milliseconds', async () => {
    const ui = createUi({ images: [] });
    await ui.waitFor(0);
  });

  it('polls until the target appears', async () => {
    tab.answers = [NO_MATCH, NO_MATCH, { x: 1, y: 1 }];
    chrome.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await ui.waitFor('#late', 2000);
    expect(tab.scripts).toHaveLength(3);
    expect(Date.now() - started).toBeGreaterThanOrEqual(180);
  });

  it('rejects with the target in the message after the timeout', async () => {
    tab.fallback = NO_MATCH;
    chrome.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('#never', 300)).rejects.toThrow('timed out waiting for #never');
    const took = Date.now() - started;
    expect(took).toBeGreaterThanOrEqual(300);
    expect(took).toBeLessThan(1000);
    expect(tab.scripts.length).toBeGreaterThanOrEqual(3);
    expect(tab.scripts.length).toBeLessThanOrEqual(5);
  });

  it('names a text target as text= in the timeout message', async () => {
    tab.fallback = NO_MATCH;
    chrome.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    await expect(ui.waitFor({ text: 'Foo' }, 0)).rejects.toThrow('timed out waiting for text=Foo');
  });

  it('tries once with a zero timeout', async () => {
    tab.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    await expect(ui.waitFor('t1', 0)).rejects.toThrow('timed out waiting for t1');
    expect(tab.scripts).toHaveLength(1);
  });

  it('defaults the timeout to 5000 ms', async () => {
    tab.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('t1')).rejects.toThrow('timed out waiting for t1');
    expect(Date.now() - started).toBeGreaterThanOrEqual(5000);
  }, 8000);

  it('succeeds at once when the target is already there', async () => {
    const ui = createUi({ images: [] });
    await ui.waitFor('t1', 0);
    expect(tab.scripts).toHaveLength(1);
  });
});

describe('waitFor stops early on anything but no match', () => {
  it('throws an invalid selector at once, well before the timeout', async () => {
    tab.fallback = INVALID;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('button[', 3000)).rejects.toThrow('invalid selector');
    expect(Date.now() - started).toBeLessThan(500);
    expect(tab.scripts).toHaveLength(1);
    expect(chrome.scripts).toEqual([]);
  });

  it('throws an invalid selector found in the chrome after a tab miss at once', async () => {
    tab.fallback = NO_MATCH;
    chrome.fallback = INVALID;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('#a', 3000)).rejects.toThrow('invalid selector');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('throws an invalid selector that appears after some misses, without waiting out the timeout', async () => {
    tab.answers = [NO_MATCH, INVALID];
    chrome.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('#a', 3000)).rejects.toThrow('invalid selector');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(tab.scripts).toHaveLength(2);
  });

  it('throws no active tab at once for a t ref', async () => {
    world.tab = undefined;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('t1', 3000)).rejects.toThrow('no active tab');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('throws no active tab at once when the tab is destroyed mid-wait', async () => {
    tab.answers = [
      NO_MATCH,
      () => {
        tab.destroyed = true;
        return NO_MATCH;
      },
    ];
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('t1', 3000)).rejects.toThrow('no active tab');
    expect(Date.now() - started).toBeLessThan(1000);
    expect(tab.scripts).toHaveLength(2);
  });

  it('throws app not ready at once with no host, and for a c ref with no chrome', async () => {
    const ui = createUi({ images: [] });
    world.host = false;
    const started = Date.now();
    await expect(ui.waitFor('#a', 3000)).rejects.toThrow('app not ready');
    world.host = true;
    world.chrome = undefined;
    await expect(ui.waitFor('c1', 3000)).rejects.toThrow('app not ready');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('throws a failure of the page script itself at once', async () => {
    tab.fallback = () => {
      throw new Error('Script failed to execute');
    };
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor('t1', 3000)).rejects.toThrow('Script failed to execute');
    expect(Date.now() - started).toBeLessThan(500);
  });

  it('still times out on a real no match for a text target', async () => {
    tab.fallback = NO_MATCH;
    chrome.fallback = NO_MATCH;
    const ui = createUi({ images: [] });
    const started = Date.now();
    await expect(ui.waitFor({ text: 'Later' }, 250)).rejects.toThrow('timed out waiting for text=Later');
    expect(Date.now() - started).toBeGreaterThanOrEqual(250);
  });

  it('keeps polling through misses on both surfaces and finds the target in the chrome', async () => {
    tab.fallback = NO_MATCH;
    chrome.answers = [NO_MATCH, NO_MATCH, { x: 2, y: 2 }];
    const ui = createUi({ images: [] });
    await ui.waitFor('#late', 2000);
    expect(chrome.scripts).toHaveLength(3);
    expect(tab.scripts).toHaveLength(3);
  });
});

describe('screenshot, errors and tabs', () => {
  it('pushes one PNG per call and returns its size, from the tab by default', async () => {
    const sink = { images: [] as { data: string; mimeType: 'image/png' }[] };
    const ui = createUi(sink);
    expect(await ui.screenshot()).toEqual({ width: 801, height: 600 });
    expect(sink.images).toEqual([{ data: Buffer.from('tab-png-1').toString('base64'), mimeType: 'image/png' }]);
    await ui.screenshot('chrome');
    expect(sink.images).toHaveLength(2);
    expect(sink.images[1]!.data).toBe(Buffer.from('chrome-png-1').toString('base64'));
    expect(tab.captures).toBe(1);
  });

  it('pushes no image when the capture surface is missing', async () => {
    world.tab = undefined;
    const sink = { images: [] as { data: string; mimeType: 'image/png' }[] };
    await expect(createUi(sink).screenshot()).rejects.toThrow('no active tab');
    expect(sink.images).toEqual([]);
  });

  it('passes since through to the error collector', async () => {
    const ui = createUi({ images: [] });
    expect(await ui.errors(3)).toEqual([{ seq: 7, at: 1, source: 'main', level: 'error', message: 'boom' }]);
    await ui.errors();
    expect(world.errorCalls).toEqual([3, undefined]);
  });

  it('lists tabs and finds the active one, or undefined', async () => {
    const ui = createUi({ images: [] });
    expect((await ui.tabs()) as unknown).toEqual([{ id: 'a' }, { id: 'b' }]);
    world.state = { tabs: [{ id: 'a' }], activeId: 'gone' };
    expect(await ui.activeTab()).toBeUndefined();
    world.state = { tabs: [], activeId: undefined };
    expect(await ui.tabs()).toEqual([]);
    expect(await ui.activeTab()).toBeUndefined();
  });
});

it('is frozen', () => {
  const ui = createUi({ images: [] }) as unknown as Record<string, unknown>;
  expect(Object.isFrozen(ui)).toBe(true);
  expect(() => {
    ui['click'] = 1;
  }).toThrow(TypeError);
  expect(typeof ui['click']).toBe('function');
});
