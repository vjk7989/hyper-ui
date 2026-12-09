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

describe('studioTheme fill-versus-ground tokens', () => {
  it('keeps every fill token distinct from every ground token', () => {
    expect(() => assertFillDistinctFromGround(studioTheme.tokens)).not.toThrow();
  });
});
