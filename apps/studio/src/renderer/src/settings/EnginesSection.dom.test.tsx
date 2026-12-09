import { afterEach, expect, test } from 'bun:test';
import { takeComplaints } from '../testing/dom.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { KeySlot } from '@studio/events';
import { t } from '@studio/i18n';
import { EnginesSection, type EnginesSectionProps } from './EnginesSection.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(async () => { root?.unmount(); });
  container?.remove();
  root = undefined;
  container = undefined;
  expect(takeComplaints()).toEqual([]);
});

const noop = (): void => {};

function props(over: Partial<EnginesSectionProps>): EnginesSectionProps {
  return {
    agents: [{ id: 'opencode', harness: 'acp', status: 'installed', version: '1.0.0' }],
    keys: [],
    tests: {},
    keyTests: {},
    isDetecting: false,
    onRefresh: noop,
    onUse: noop,
    onTest: noop,
    onTestKey: noop,
    onRemoveKey: noop,
    onSaveKey: async () => ({ ok: true, keys: [] }),
    ...over,
  };
}

async function mount(p: EnginesSectionProps): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root!.render(<EnginesSection {...p} />); });
  return container;
}

test('a saved Claude key says it replaces the subscription, and Test and Remove name its slot', async () => {
  const tested: KeySlot[] = [];
  const removed: KeySlot[] = [];
  const view = await mount(props({
    keys: [{ slot: 'claude', kind: 'anthropic', hint: '…abcd', addedAt: 1 }],
    onTestKey: (slot) => tested.push(slot),
    onRemoveKey: (slot) => removed.push(slot),
  }));
  expect(view.querySelector('[data-testid="settings-key-claude"]')?.textContent).toContain(t('engines.key.claudeReplaces'));
  await act(async () => { view.querySelector<HTMLButtonElement>('[data-testid="settings-key-test-action-claude"]')!.click(); });
  await act(async () => { view.querySelector<HTMLButtonElement>('[data-testid="settings-key-remove-claude"]')!.click(); });
  expect(tested).toEqual(['claude']);
  expect(removed).toEqual(['claude']);
});

test('a key for another slot carries no subscription warning, and Refresh asks for a new detection', async () => {
  let refreshed = 0;
  const view = await mount(props({ keys: [{ slot: 'gemini', kind: 'gemini', hint: '…wxyz', addedAt: 1 }], onRefresh: () => { refreshed += 1; } }));
  expect(view.querySelector('[data-testid="settings-key-gemini"]')?.textContent).not.toContain(t('engines.key.claudeReplaces'));
  await act(async () => { view.querySelector<HTMLButtonElement>('[data-testid="settings-engines-refresh"]')!.click(); });
  expect(refreshed).toBe(1);
});

test('with no agents yet, a running detection reads as searching', async () => {
  const view = await mount(props({ agents: [], isDetecting: true }));
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.searching'));
});

test('with no agents after detection, the list says none were found', async () => {
  const view = await mount(props({ agents: [], isDetecting: false }));
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.empty'));
});

test('the empty message follows isDetecting when a refresh starts and ends', async () => {
  const view = await mount(props({ agents: [], isDetecting: false }));
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.empty'));
  await act(async () => { root!.render(<EnginesSection {...props({ agents: [], isDetecting: true })} />); });
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.searching'));
  await act(async () => { root!.render(<EnginesSection {...props({ agents: [], isDetecting: false })} />); });
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.empty'));
});

test('a detection running over known agents keeps the rows and shows no empty message', async () => {
  const view = await mount(props({ isDetecting: true }));
  expect(view.querySelector('[data-testid="detected-agents-empty"]')).toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-opencode"]')).not.toBeNull();
  expect(view.textContent).not.toContain(t('engines.detected.searching'));
});
