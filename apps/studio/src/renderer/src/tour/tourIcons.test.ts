import { expect, it } from 'bun:test';
import { TOUR_ICONS } from './tourIcons.js';

it('gives every tour icon a drawing at the 1.5 stroke and no other', () => {
  const off = Object.entries(TOUR_ICONS).flatMap(([name, markup]) => {
    const widths = [...markup.matchAll(/stroke-width="([^"]*)"/g)].map((match) => match[1]);
    return markup.trim() !== '' && widths.length > 0 && widths.every((width) => width === '1.5') ? [] : [name];
  });
  expect(Object.keys(TOUR_ICONS).length).toBeGreaterThan(0);
  expect(off).toEqual([]);
});
