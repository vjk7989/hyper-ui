import { readFileSync } from 'node:fs';
import { expect, it } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { t } from '@studio/i18n';
import { OnlookMark } from './OnlookMark.js';
import { OnlookWordmark } from './OnlookWordmark.js';

it('sets the mark beside the product name in a 244 by 48 box', () => {
  const markup = renderToStaticMarkup(<OnlookWordmark />);
  const mark = renderToStaticMarkup(<OnlookMark />).replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '');
  expect(markup).toContain('viewBox="0 0 244 48"');
  expect(markup).toContain(mark);
  expect(markup.match(/<text[^>]*>([^<]*)<\/text>/)?.[1]).toBe(t('app.name'));
});

it('takes the product name from the catalog rather than writing it in', () => {
  expect(readFileSync(new URL('./OnlookWordmark.tsx', import.meta.url), 'utf8')).not.toContain('Hyper UI');
});
