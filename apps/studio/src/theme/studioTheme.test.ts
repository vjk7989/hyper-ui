// `tsconfig.theme.json` sets `types: []`; this opts one file into Bun's test types
// without widening that project.
/// <reference types="bun" />
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'bun:test';
import { studioTheme } from './studioTheme.js';

const FILL_TOKENS = ['--color-skeleton', '--color-background-gray', '--color-track'] as const;

const GROUND_TOKENS = [
  '--color-background-body',
  '--color-background-muted',
  '--color-background-card',
  '--color-background-popover',
] as const;

function assertFillDistinctFromGround(tokens: Record<string, string>): void {
  for (const fill of FILL_TOKENS) {
    for (const ground of GROUND_TOKENS) {
      if (tokens[fill] === tokens[ground]) {
        throw new Error(
          `${fill} (${tokens[fill]}) equals ${ground} (${tokens[ground]}) — a fill token must never match a ground token`,
        );
      }
    }
  }
}

describe('studioTheme radii', () => {
  const RADII = { '--radius-element': '6px', '--radius-container': '12px', '--radius-page': '16px', '--radius-chat': '12px' };

  it('match in the source, the generated sheet and the generated module', () => {
    const css = readFileSync(new URL('../renderer/src/theme/studio.css', import.meta.url), 'utf8');
    const scope = css.match(/@scope \(\[data-astryx-theme="studio"\]\)[^{]*\{\s*:scope \{([^}]+)\}/)?.[1];
    const js = readFileSync(new URL('../renderer/src/theme/studio.js', import.meta.url), 'utf8');
    expect(scope).toBeDefined();
    for (const [token, value] of Object.entries(RADII)) {
      expect(studioTheme.tokens[token]).toBe(value);
      expect(scope).toContain(`${token}: ${value};`);
      expect(js).toContain(`"${token}": "${value}"`);
    }
  });
});

describe('studioTheme accent', () => {
  const ACCENT = { '--color-accent': 'var(--studio-brand)', '--color-text-accent': 'var(--studio-brand-light)', '--color-on-accent': '#ffffff' };
  const css = readFileSync(new URL('../renderer/src/theme/studio.css', import.meta.url), 'utf8');
  const styles = readFileSync(new URL('../renderer/src/styles.css', import.meta.url), 'utf8');

  it('matches in the source, the generated sheet and the generated module', () => {
    const scope = css.match(/@scope \(\[data-astryx-theme="studio"\]\)[^{]*\{\s*:scope \{([^}]+)\}/)?.[1];
    const js = readFileSync(new URL('../renderer/src/theme/studio.js', import.meta.url), 'utf8');
    expect(scope).toBeDefined();
    for (const [token, value] of Object.entries(ACCENT)) {
      expect(studioTheme.tokens[token]).toBe(value);
      expect(scope).toContain(`${token}: ${value};`);
      expect(js).toContain(`"${token}": "${value}"`);
    }
  });

  it('resolves to the violet brand pair the global sheet declares', () => {
    expect(styles).toContain('--studio-brand: #7c3aed;');
    expect(styles).toContain('--studio-brand-light: #8b5cf6;');
  });

  it('paints a primary button in the accent and its ink', () => {
    expect(css.match(/\.astryx-button\.primary \{([^}]+)\}/)?.[1]).toMatch(/^\s*background-color: var\(--color-accent\);\s*color: var\(--color-on-accent\);\s*$/);
  });

  it('inks the canvas accent dark, against its light teal', () => {
    expect(styles.match(/\[data-accent='canvas'\] \{([^}]+)\}/)?.[1]).toContain('--color-on-accent: var(--color-on-light);');
  });
});

describe('studioTheme fill-versus-ground tokens', () => {
  it('keeps every fill token distinct from every ground token', () => {
    expect(() => assertFillDistinctFromGround(studioTheme.tokens)).not.toThrow();
  });
});
