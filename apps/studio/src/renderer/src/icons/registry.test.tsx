import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'bun:test';
import { getIconRegistry, resetIcons } from '@astryxdesign/core/Icon';
import { isValidElement } from 'react';
import { registerStudioIcons } from './registry.js';

afterEach(() => resetIcons());

describe('the studio icon registry', () => {
  it('fills every slot with an element sized 1em at the 1.5 stroke', () => {
    resetIcons();
    registerStudioIcons();
    const off = Object.entries(getIconRegistry()).flatMap(([slot, icon]) =>
      isValidElement<{ size?: unknown; strokeWidth?: unknown }>(icon) && icon.props.size === '1em' && icon.props.strokeWidth === 1.5 ? [] : [slot]);
    expect(off).toEqual([]);
  });

  it('draws from lucide-react alone, with no trace of the icon set it replaced', () => {
    const root = new URL('../../../../../../', import.meta.url);
    const manifest = JSON.parse(readFileSync(new URL('apps/studio/package.json', root), 'utf8'));
    expect(manifest.devDependencies['lucide-react']).toBe('1.88.0');
    const found = spawnSync('git', ['grep', '-l', '-e', '@central-icons[-]react', '--', 'apps', 'packages', 'tests'], {
      cwd: fileURLToPath(root), encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' },
    });
    expect([found.status, found.stdout]).toEqual([1, '']);
  });
});
