import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { ACP_AGENT_IDS } from '@studio/events';
import { ClaudeMarkIcon, GlyphSelect, HOTKEY_GLYPHS, modelMarkIcon, PlusIcon } from './glyphs.js';

describe('the model mark', () => {
  it('never draws the Claude mark for acp, with or without an agent', () => {
    expect([undefined, ...ACP_AGENT_IDS].map((agent) => modelMarkIcon('acp', agent)).filter((icon) => icon === ClaudeMarkIcon)).toEqual([]);
  });

  it('still reads an absent harness as Claude', () => {
    expect(modelMarkIcon(undefined)).toBe(ClaudeMarkIcon);
  });
});

describe('the glyphs', () => {
  it('draw an svg at the 1.5 stroke and keep a passed mode off the DOM', () => {
    const markup = renderToStaticMarkup(<PlusIcon mode="filled" />);
    expect(markup).toStartWith('<svg');
    expect(markup).toContain('stroke-width="1.5"');
    expect(markup).not.toContain('mode=');
  });

  it('draw every hotkey glyph the same way', () => {
    const off = Object.entries(HOTKEY_GLYPHS).flatMap(([name, Glyph]) => {
      const markup = renderToStaticMarkup(<Glyph mode="filled" />);
      return markup.startsWith('<svg') && markup.includes('stroke-width="1.5"') && !markup.includes('mode=') ? [] : [name];
    });
    expect(off).toEqual([]);
  });

  it('draw color="inherit" as currentColor, since an svg stroke cannot inherit', () => {
    for (const markup of [renderToStaticMarkup(<GlyphSelect color="inherit" />), renderToStaticMarkup(<PlusIcon color="inherit" />)]) {
      expect(markup).toContain('stroke="currentColor"');
      expect(markup).not.toContain('stroke="inherit"');
    }
  });
});
