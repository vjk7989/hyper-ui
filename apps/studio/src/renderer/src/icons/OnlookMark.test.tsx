import { expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { OnlookMark } from './OnlookMark.js';

it('draws the mark as a currentColor outline in its own viewBox, with nothing clipped', () => {
  const markup = renderToStaticMarkup(<OnlookMark />);
  expect(markup).not.toContain('clip');
  expect(markup).toContain('stroke="currentColor"');
  expect(markup).toContain('stroke-width="44"');
  expect(markup).toContain('viewBox="280 210 700 820"');
});
