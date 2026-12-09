import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication } from '@playwright/test';
import { closeStudio, isTargetPresent, launchStudio, missingHint, type Target } from './launch.js';

const target = (process.env['STUDIO_TARGET'] ?? 'build') as Target;

async function untilExists(path: string, limitMs: number): Promise<void> {
  const deadline = Date.now() + limitMs;
  while (!existsSync(path)) {
    if (Date.now() > deadline) throw new Error(`${path} did not appear`);
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}

test('the CLI drives the app: snapshot, click, eval, errors and screenshot', async () => {
  test.setTimeout(120_000);
  expect(isTargetPresent(target), missingHint(target)).toBe(true);
  const stateRoot = mkdtempSync(join(tmpdir(), 'studio-e2e-control-'));
  const out = mkdtempSync(join(tmpdir(), 'studio-e2e-control-out-'));
  let app: ElectronApplication | undefined;
  try {
    app = await launchStudio(target, { STUDIO_STATE_ROOT: stateRoot, STUDIO_MCP_PORT: '0' });
    await untilExists(join(stateRoot, 'mcp.json'), 20_000);
    await untilExists(join(stateRoot, 'hyperui-cli.mjs'), 20_000);
    const cli = (...args: string[]): string => {
      try {
        return execFileSync(process.execPath, [join(stateRoot, 'hyperui-cli.mjs'), ...args], { encoding: 'utf8' });
      } catch (error) {
        const failed = error as { message: string; stdout?: string; stderr?: string };
        throw new Error(`${failed.message}
stdout: ${failed.stdout ?? ''}
stderr: ${failed.stderr ?? ''}`);
      }
    };

    interface Surface {
      elements: Array<{ name?: string }>;
    }
    const snapshot = JSON.parse(cli('snapshot')) as { chrome: Surface; tab: Surface };
    const controls = [...snapshot.chrome.elements, ...snapshot.tab.elements];
    expect(controls.length).toBeGreaterThan(0);
    expect(controls.some((control) => /settings/i.test(control.name ?? ''))).toBe(true);

    cli('click', 'text=Settings');
    const text = cli(
      'eval',
      "await ui.waitFor('[data-testid=settings-dialog]'); return ui.text('[data-testid=settings-dialog]')",
    );
    expect(text.trim().length).toBeGreaterThan(0);

    expect(Array.isArray(JSON.parse(cli('errors')))).toBe(true);

    const png = join(out, 's.png');
    cli('screenshot', png);
    expect([...readFileSync(png).subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
  } finally {
    await closeStudio(app);
    rmSync(stateRoot, { recursive: true, force: true });
    rmSync(out, { recursive: true, force: true });
  }
});
