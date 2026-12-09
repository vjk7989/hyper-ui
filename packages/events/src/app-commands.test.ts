import { describe, expect, test } from 'bun:test';
import { BRAND_LINKS, isHelpAction } from './app-commands.js';

describe('the brand links', () => {
  test('point at the three sites', () => {
    expect(BRAND_LINKS).toEqual({ pavii: 'https://pavii.tech', hyper0x: 'https://hyper0x.org', buckleson: 'https://buckleson.com' });
  });

  test('are Help actions', () => {
    expect(['pavii', 'hyper0x', 'buckleson'].every(isHelpAction)).toBe(true);
  });

  test('admit no near miss, empty value or non-string as a Help action', () => {
    expect(['Pavii', 'hyper0X', ' pavii', 'https://pavii.tech', '', null, undefined, 0, {}].some(isHelpAction)).toBe(false);
  });
});
