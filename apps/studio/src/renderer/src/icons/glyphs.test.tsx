import { describe, expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { GlyphSelect, HOTKEY_GLYPHS, PlusIcon } from './glyphs.js';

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
