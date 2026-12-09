import '../testing/dom.js';
import { expect, it, mock } from 'bun:test';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { ModelEffortMenu } from './ModelEffortMenu.js';
import { permissionModeControls } from './composerControls.js';
import { ForwardIcon } from '../icons/glyphs.js';
import { t } from '@studio/i18n';

it('keeps permissions reachable when the model catalog is unavailable', async () => {
  const container = document.createElement('div');
  const root = createRoot(container);
  try {
    for (const mode of ['default', 'danger-full-access'] as const) {
      const permission = permissionModeControls({ mode, offered: mode === 'default' ? ['default', 'acceptEdits', 'auto', 'plan'] : ['danger-full-access'], setMode: () => {} });
      await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled permission={permission} />));
      expect(container.querySelector<HTMLButtonElement>('button')?.disabled).toBe(false);
    }
    await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled />));
    expect(container.querySelector<HTMLButtonElement>('button')?.disabled).toBe(true);
  } finally {
    await act(async () => root.unmount());
  }
});

it.each([true, false])('offers the other agent with an empty catalog, ready=%s', async (ready) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onClick = mock(() => {});
  try {
    await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled agentActions={[{ target: { harness: 'codex' }, ready, isCurrent: false, isDisabled: false, onClick }]} />));
    const trigger = container.querySelector<HTMLButtonElement>('button');
    expect(trigger?.disabled).toBe(false);
    await act(async () => trigger?.click());
    const action = document.querySelector<HTMLElement>('[data-testid="chat-switch-agent"]');
    expect(action?.textContent).toContain(t(ready ? 'chat.error.useOther' : 'chat.error.setUpOther', { other: t('agent.name.codex') }));
    expect(document.body.textContent?.includes(t('chat.composer.agent.consequence'))).toBe(ready);
    expect(document.querySelector('[role="menu"]')?.textContent).not.toContain(t('chat.composer.menu.heading'));
    expect(action?.getAttribute('data-selected')).toBeNull();
    await act(async () => action?.click());
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(trigger?.getAttribute('aria-expanded')).toBe('false');
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it.each([false, true])('honors focused keyboard activation, disabled=%s', async (isDisabled) => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onClick = mock(() => {});
  try {
    await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled agentActions={[{ target: { harness: 'claude' }, ready: false, isCurrent: false, isDisabled, onClick }]} />));
    const trigger = container.querySelector<HTMLButtonElement>('button');
    expect(trigger?.disabled).toBe(false);
    for (const key of ['Enter', ' ']) {
      if (trigger?.getAttribute('aria-expanded') !== 'true') await act(async () => trigger?.click());
      await act(async () => { await new Promise<void>((resolve) => requestAnimationFrame(() => resolve())); });
      const action = document.querySelector<HTMLElement>('[data-testid="chat-switch-agent"]');
      expect(action).not.toBeNull();
      expect(action?.getAttribute('aria-disabled') === 'true').toBe(isDisabled);
      action?.focus();
      expect(document.activeElement === action).toBe(true);
      const before = onClick.mock.calls.length;
      await act(async () => action?.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })));
      expect(onClick).toHaveBeenCalledTimes(before + (isDisabled ? 0 : 1));
      expect(trigger?.getAttribute('aria-expanded')).toBe(isDisabled ? 'true' : 'false');
    }
    if (isDisabled) {
      await act(async () => document.querySelector<HTMLElement>('[data-testid="chat-switch-agent"]')?.click());
      expect(onClick).not.toHaveBeenCalled();
    }
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('lists every engine, marks the current one, and switches only to another', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onClaude = mock(() => {});
  const onGemini = mock(() => {});
  try {
    const actions = [
      { target: { harness: 'claude' as const }, ready: true, isCurrent: true, isDisabled: false, onClick: onClaude },
      { target: { harness: 'acp' as const, acpAgent: 'gemini' as const }, ready: true, isCurrent: false, isDisabled: false, onClick: onGemini },
    ];
    await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled agentActions={actions} />));
    await act(async () => container.querySelector<HTMLButtonElement>('button')?.click());
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="chat-switch-agent"]')];
    expect(rows.map((row) => row.textContent)).toEqual([expect.stringContaining(t('agent.name.claude')), expect.stringContaining(t('chat.error.useOther', { other: t('agent.name.gemini') }))]);
    expect(rows[0]?.textContent).not.toContain(t('chat.error.useOther', { other: t('agent.name.claude') }));
    await act(async () => rows[0]?.click());
    expect(onClaude).not.toHaveBeenCalled();
    await act(async () => rows[1]?.click());
    expect(onGemini).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});

it('marks a current ACP row, and neither it nor a locked row sends anything', async () => {
  const container = document.createElement('div');
  document.body.appendChild(container);
  const root = createRoot(container);
  const onGemini = mock(() => {});
  const onCodex = mock(() => {});
  try {
    const actions = [
      { target: { harness: 'acp' as const, acpAgent: 'gemini' as const }, ready: true, isCurrent: true, isDisabled: false, onClick: onGemini },
      { target: { harness: 'codex' as const }, ready: true, isCurrent: false, isDisabled: true, onClick: onCodex },
    ];
    await act(async () => root.render(<ModelEffortMenu icon={ForwardIcon} label="Model" size={18} testId="model" modelRows={[]} isDisabled agentActions={actions} />));
    await act(async () => container.querySelector<HTMLButtonElement>('button')?.click());
    const rows = [...document.querySelectorAll<HTMLElement>('[data-testid="chat-switch-agent"]')];
    expect(rows[0]?.getAttribute('data-selected')).toBe('true');
    expect(rows[0]?.textContent).toBe(t('agent.name.gemini'));
    await act(async () => rows[0]?.click());
    await act(async () => rows[1]?.click());
    expect([onGemini.mock.calls.length, onCodex.mock.calls.length]).toEqual([0, 0]);
  } finally {
    await act(async () => root.unmount());
    container.remove();
  }
});
