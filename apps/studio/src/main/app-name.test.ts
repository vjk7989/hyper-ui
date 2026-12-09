import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { t } from '@studio/i18n';
import { buildIdentity } from './build-kind.js';

const startup = readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
const menu = readFileSync(new URL('./menu/index.ts', import.meta.url), 'utf8');

describe('the Safe Storage application name', () => {
  it('sets the packaged namespace before ready without changing the development namespace', () => {
    const naming = "app.setName(OFFICIAL_BUILD ? (app.isPackaged ? identity.appId : 'Hyper UI Development') : identity.productName)";
    expect(startup).toContain(naming);
    expect(startup.indexOf(naming)).toBeLessThan(startup.indexOf('app.whenReady()'));
  });

  it('keeps user data pinned independently of the Safe Storage namespace', () => {
    expect(startup).toContain("join(app.getPath('appData'), identity.dataFolder)");
    expect(buildIdentity(true).dataFolder).toBe('Onlook Studio');
    expect(buildIdentity(false).dataFolder).toBe('Hyper UI');
    expect(startup).toContain("app.setPath('userData', pinnedUserData)");
  });

  it('names the tabbed native window Onlook independently of the Safe Storage namespace', () => {
    const window = readFileSync(new URL('./tabs/window.ts', import.meta.url), 'utf8');
    const options = window.match(/new BaseWindow\(\{([\s\S]*?)\n    \}\)/)?.[1];
    expect(options).toBeDefined();
    expect(options).toContain("title: t('app.name')");
    expect(t('app.name')).toBe('Hyper UI');
  });

  it('keeps the application menu and native role labels named Hyper UI', () => {
    expect(menu).not.toMatch(/label:\s*app\.name/);
    expect(menu).toContain("label: t('app.name')");
    expect(menu).toContain("{ role: 'about', label: t('menu.about') }");
    expect(menu).toContain("{ role: 'hide' as const, label: t('menu.hide') }");
    expect(menu).toContain("{ role: 'quit', label: t('menu.quit') }");
    expect(t('app.name')).toBe('Hyper UI');
    expect(t('menu.quit')).toBe('Quit Hyper UI');
    expect(t('menu.about')).toBe('About Hyper UI');
    expect(t('menu.hide')).toBe('Hide Hyper UI');
  });

  it('keeps the About panel named Onlook rather than the encryption namespace', () => {
    expect(startup).toContain("applicationName: t('app.name')");
    expect(buildIdentity(true).productName).toBe('Onlook');
    expect(buildIdentity(false).productName).toBe('Hyper UI');
    expect(startup).not.toContain('app.getName()');
  });

  it('credits Pavii, Hyper 0x and Buckleson in the About panel', () => {
    const about = startup.match(/app\.setAboutPanelOptions\(\{([\s\S]*?)\n  \}\);/)?.[1];
    expect(about).toContain('website: BRAND_LINKS.pavii,');
    expect(about).toContain("copyright: '© 2026 Buckleson, Hyper 0x, Pavii',");
    expect(about).toContain("credits: [`Pavii ${BRAND_LINKS.pavii}`, `Hyper 0x ${BRAND_LINKS.hyper0x}`, `Buckleson ${BRAND_LINKS.buckleson}`].join('\\n'),");
  });

  it.each(['index.ts', 'reset/index.ts', 'workspace/remove-project.ts', 'tabs/close-dialog.ts', 'updater/location.ts'])('%s pins native dialog titles to Onlook instead of the storage name', (path) => {
    const source = readFileSync(new URL(`./${path}`, import.meta.url), 'utf8');
    const dialogs = [...source.matchAll(/(?:showMessageBoxSync|showMessageBox|show)\(\{([\s\S]*?)\n\s*\}\)/g)];
    expect(dialogs.length).toBeGreaterThan(0);
    for (const dialog of dialogs) expect(dialog[1]).toContain("title: t('app.name')");
  });
});

function stringLiterals(source: string): string[] {
  const found: string[] = [];
  let at = 0;
  let previous = '';
  const lex = (endsAtBrace: boolean): void => {
    let depth = 0;
    while (at < source.length) {
      const char = source[at]!;
      const next = source[at + 1];
      if (char === '/' && next === '/') {
        while (at < source.length && source[at] !== '\n') at++;
      } else if (char === '/' && next === '*') {
        at = (source.indexOf('*/', at + 2) + 1 || source.length - 1) + 1;
      } else if (char === '"' || char === "'" || char === '`') {
        let text = '';
        at++;
        while (at < source.length && source[at] !== char) {
          if (source[at] === '\\') { text += source[at + 1]; at += 2; }
          else if (char === '`' && source[at] === '$' && source[at + 1] === '{') { found.push(text); text = ''; at += 2; lex(true); }
          else text += source[at++];
        }
        at++;
        found.push(text);
        previous = 'x';
      } else if (char === '/' && !/[\w$)\]]/.test(previous)) {
        let inClass = false;
        at++;
        while (at < source.length && (source[at] !== '/' || inClass)) {
          if (source[at] === '\\') at++;
          else if (source[at] === '[') inClass = true;
          else if (source[at] === ']') inClass = false;
          at++;
        }
        at++;
        previous = 'x';
      } else {
        if (char === '{') depth++;
        if (char === '}') {
          if (endsAtBrace && depth === 0) { at++; return; }
          depth--;
        }
        if (!/\s/.test(char)) previous = char;
        at++;
      }
    }
  };
  lex(false);
  return found;
}

describe('the agent and tool text', () => {
  const files = [
    ...['canvas-tools', 'studio-tools', 'prompt-content', 'artifact-tools', 'project-setup-tools', 'delete-project-file'].map((name) => `agent-host/${name}.ts`),
    ...['approvals', 'session', 'tools'].map((name) => `agent-host/appserver/${name}.ts`),
    ...['cdp', 'not-drawing', 'off-page', 'off-page-capture', 'agent'].map((name) => `canvas/${name}.ts`),
    ...['tools', 'folder', 'cursor-tools', 'primer', 'blank-projects', 'open-folder', 'files', 'emote', 'element-point', 'open-project'].map((name) => `mcp/${name}.ts`),
    'mcp/bridge.mjs',
    'starter/adapters/static.ts',
    'starter/adapters/react.ts',
  ];
  const literals = (path: string): string[] => stringLiterals(readFileSync(new URL(`./${path}`, import.meta.url), 'utf8'));

  it('finds the legacy name where it is still kept, so a clean scan means something', () => {
    expect(literals('starter/retire.ts')).toContain('Onlook Studio');
  });

  it.each(files)('%s names no Onlook in any string it says', (path) => {
    expect(literals(path).filter((literal) => /\bOnlook\b/.test(literal))).toEqual([]);
  });
});
