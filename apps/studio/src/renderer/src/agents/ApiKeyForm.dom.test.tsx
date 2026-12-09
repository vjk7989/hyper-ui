import { afterEach, expect, test } from 'bun:test';
import { takeComplaints } from '../testing/dom.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import type { SaveKeyRequest, SaveKeyResult } from '@studio/events';
import { t } from '@studio/i18n';
import { ApiKeyForm } from './ApiKeyForm.js';

let root: Root | undefined;
let container: HTMLDivElement | undefined;

afterEach(async () => {
  await act(async () => { root?.unmount(); });
  container?.remove();
  root = undefined;
  container = undefined;
  expect(takeComplaints()).toEqual([]);
});

async function mount(onSave: (request: SaveKeyRequest) => Promise<SaveKeyResult>): Promise<HTMLDivElement> {
  container = document.createElement('div');
  document.body.appendChild(container);
  root = createRoot(container);
  await act(async () => { root!.render(<ApiKeyForm onSave={onSave} />); });
  return container;
}

async function type(view: HTMLElement, testId: string, value: string): Promise<void> {
  const input = view.querySelector<HTMLInputElement>(`[data-testid="${testId}"] input, input[data-testid="${testId}"]`)!;
  await act(async () => {
    input.focus();
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { key: 'a', bubbles: true }));
  });
}

const save = (view: HTMLElement): HTMLButtonElement => view.querySelector<HTMLButtonElement>('[data-testid="api-key-save"]')!;

test('the default kind is Anthropic: only the key is asked for, and it says it replaces the subscription', async () => {
  const view = await mount(async () => ({ ok: true, keys: [] }));
  expect(view.querySelector('[data-testid="api-key-base-url"]')).toBeNull();
  expect(view.querySelector('[data-testid="api-key-model"]')).toBeNull();
  expect(view.querySelector('[data-testid="api-key-engine"]')).toBeNull();
  expect(view.querySelector('[data-testid="api-key-claude-replaces"]')).not.toBeNull();
  expect(save(view).disabled).toBe(true);
});

test('Save sends the request and clears the secret', async () => {
  const sent: SaveKeyRequest[] = [];
  const view = await mount(async (request) => { sent.push(request); return { ok: true, keys: [] }; });
  await type(view, 'api-key-secret', 'sk-test');
  expect(save(view).disabled).toBe(false);
  await act(async () => { save(view).click(); });
  expect(sent).toEqual([{ kind: 'anthropic', secret: 'sk-test' }]);
  expect(view.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe('');
});

test('a key of only spaces cannot be saved', async () => {
  const view = await mount(async () => ({ ok: true, keys: [] }));
  await type(view, 'api-key-secret', '   ');
  expect(save(view).disabled).toBe(true);
});

test('the key is typed into a password field and sent trimmed', async () => {
  const sent: SaveKeyRequest[] = [];
  const view = await mount(async (request) => { sent.push(request); return { ok: true, keys: [] }; });
  await type(view, 'api-key-secret', '  sk-test  ');
  await act(async () => { save(view).click(); });
  expect(view.querySelector('input[type="password"]')).not.toBeNull();
  expect(sent[0]?.secret).toBe('sk-test');
});

test('an invalid save names the invalid reason', async () => {
  const view = await mount(async () => ({ ok: false, reason: 'invalid' }));
  await type(view, 'api-key-secret', 'sk-test');
  await act(async () => { save(view).click(); });
  expect(view.textContent).toContain(t('engines.key.error.invalid'));
});

test('a refused save keeps the key typed and names the reason', async () => {
  const view = await mount(async () => ({ ok: false, reason: 'encryption-unavailable' }));
  await type(view, 'api-key-secret', 'sk-test');
  await act(async () => { save(view).click(); });
  expect(view.textContent).toContain(t('engines.key.error.encryption'));
  expect(view.querySelector<HTMLInputElement>('input[type="password"]')!.value).toBe('sk-test');
});
