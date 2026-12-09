import { readFileSync } from 'node:fs';
import { expect, it } from 'bun:test';

it('makes the chosen projects folder under the Hyper UI name', () => {
  const source = readFileSync(new URL('./machine.ts', import.meta.url), 'utf8');
  expect(source).toContain("join(picked.filePaths[0], 'Hyper UI Projects')");
});
