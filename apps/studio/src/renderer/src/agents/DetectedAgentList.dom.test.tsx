import { afterEach, expect, test } from 'bun:test';
import { takeComplaints } from '../testing/dom.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { DetectedAgent } from '@studio/events';
import { t } from '@studio/i18n';
import { DetectedAgentList } from './DetectedAgentList.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(async () => { root?.unmount(); });
  container?.remove();
  root = undefined;
  container = undefined;
  expect(takeComplaints()).toEqual([]);
});

const AGENTS: DetectedAgent[] = [
  { id: 'opencode', harness: 'acp', status: 'installed', version: '1.19.6', via: 'path' },
  { id: 'gemini', harness: 'acp', status: 'npx', via: 'npx' },
  { id: 'pi', harness: 'acp', status: 'missing' },
];

async function mount(ui: React.ReactNode): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root!.render(ui); });
  return container;
}

test('a row shows the version, and a missing agent offers neither Use nor Test', async () => {
  const view = await mount(<DetectedAgentList agents={AGENTS} tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agent-opencode"]')?.textContent).toContain('1.19.6');
  expect(view.querySelector('[data-testid="detected-agent-use-opencode"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-use-gemini"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-use-pi"]')).toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-test-action-pi"]')).toBeNull();
});

test('Use and Test report the row they were pressed on', async () => {
  const used: string[] = [];
  const tested: string[] = [];
  const view = await mount(<DetectedAgentList agents={AGENTS} tests={{}} onUse={(agent) => used.push(agent.id)} onTest={(agent) => tested.push(agent.id)} />);
  await act(async () => { view.querySelector<HTMLButtonElement>('[data-testid="detected-agent-use-gemini"]')!.click(); });
  await act(async () => { view.querySelector<HTMLButtonElement>('[data-testid="detected-agent-test-action-opencode"]')!.click(); });
  expect(used).toEqual(['gemini']);
  expect(tested).toEqual(['opencode']);
});

test('the agent in use cannot be chosen again, and a test outcome is shown on its row', async () => {
  const view = await mount(<DetectedAgentList agents={AGENTS} activeId="opencode" tests={{ opencode: 'auth' }} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector<HTMLButtonElement>('[data-testid="detected-agent-use-opencode"]')?.disabled).toBe(true);
  expect(view.querySelector('[data-testid="detected-agent-test-opencode"]')?.getAttribute('data-outcome')).toBe('auth');
});

test('a broken agent offers Test but not Use', async () => {
  const view = await mount(<DetectedAgentList agents={[{ id: 'qwen', harness: 'acp', status: 'broken', via: 'path' }]} tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agent-test-action-qwen"]')).not.toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-use-qwen"]')).toBeNull();
});

test('an empty list says so', async () => {
  const view = await mount(<DetectedAgentList agents={[]} tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agents-empty"]')).not.toBeNull();
});

test('an empty list says it is still looking while a search runs', async () => {
  const view = await mount(<DetectedAgentList agents={[]} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />);
  const message = view.querySelector('[data-testid="detected-agents-empty"]')?.textContent;
  expect(message).toBe(t('engines.detected.searching'));
  expect(message).not.toBe(t('engines.detected.empty'));
});

test('an empty list says nothing was found once the search is over', async () => {
  const view = await mount(<DetectedAgentList agents={[]} isSearching={false} tests={{}} onUse={() => {}} onTest={() => {}} />);
  const message = view.querySelector('[data-testid="detected-agents-empty"]')?.textContent;
  expect(message).toBe(t('engines.detected.empty'));
  expect(message).not.toBe(t('engines.detected.searching'));
});

test('an empty list with no search flag says nothing was found', async () => {
  const view = await mount(<DetectedAgentList agents={[]} tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.empty'));
});

test('the empty message follows the search flag as it flips', async () => {
  const view = await mount(<DetectedAgentList agents={[]} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.searching'));
  await act(async () => { root!.render(<DetectedAgentList agents={[]} isSearching={false} tests={{}} onUse={() => {}} onTest={() => {}} />); });
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.empty'));
  await act(async () => { root!.render(<DetectedAgentList agents={[]} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />); });
  expect(view.querySelector('[data-testid="detected-agents-empty"]')?.textContent).toBe(t('engines.detected.searching'));
});

for (const isSearching of [true, false, undefined]) {
  test(`a non-empty list shows its rows and no empty message (isSearching ${String(isSearching)})`, async () => {
    const view = await mount(<DetectedAgentList agents={AGENTS} {...(isSearching === undefined ? {} : { isSearching })} tests={{}} onUse={() => {}} onTest={() => {}} />);
    expect(view.querySelector('[data-testid="detected-agents-empty"]')).toBeNull();
    expect(view.textContent).not.toContain(t('engines.detected.searching'));
    expect(view.textContent).not.toContain(t('engines.detected.empty'));
    expect(view.querySelector('[data-testid="detected-agent-opencode"]')).not.toBeNull();
  });
}

test('a list holding only a missing agent still shows the row, not an empty message', async () => {
  const view = await mount(<DetectedAgentList agents={[{ id: 'pi', harness: 'acp', status: 'missing' }]} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agents-empty"]')).toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-pi"]')).not.toBeNull();
});

test('agents arriving mid-search replace the searching message with rows', async () => {
  const view = await mount(<DetectedAgentList agents={[]} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />);
  expect(view.querySelector('[data-testid="detected-agents-empty"]')).not.toBeNull();
  await act(async () => { root!.render(<DetectedAgentList agents={AGENTS} isSearching tests={{}} onUse={() => {}} onTest={() => {}} />); });
  expect(view.querySelector('[data-testid="detected-agents-empty"]')).toBeNull();
  expect(view.querySelector('[data-testid="detected-agent-gemini"]')).not.toBeNull();
});
