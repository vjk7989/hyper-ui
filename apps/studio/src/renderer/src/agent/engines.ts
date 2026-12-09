import { create } from 'zustand';
import { ACP_AGENT_IDS, type AgentCatalogId, type DetectedAgent, type KeySlot, type KeySummary, type SaveKeyRequest, type SaveKeyResult, type SetHarnessRequest } from '@studio/events';
import { studio } from '../bridge.js';
import { ignoreRefusal } from '../refusal.js';
import { useSettingsStore } from '../settings/store.js';
import type { EngineTestState } from '../agents/DetectedAgentList.js';

interface EnginesState {
  agents: DetectedAgent[];
  keys: KeySummary[];
  /** Absent until the first detect settles; detection runs on demand only, never on a timer. */
  hasDetected: boolean;
  isDetecting: boolean;
  tests: Partial<Record<AgentCatalogId, EngineTestState>>;
  keyTests: Partial<Record<KeySlot, EngineTestState>>;
}

export const useEnginesStore = create<EnginesState>()(() => ({
  agents: [],
  keys: [],
  hasDetected: false,
  isDetecting: false,
  tests: {},
  keyTests: {},
}));

export async function detectEngines(refresh = false): Promise<void> {
  if (useEnginesStore.getState().isDetecting) return;
  useEnginesStore.setState({ isDetecting: true });
  const [agents, keys] = await Promise.all([
    studio().enginesDetect(refresh ? { refresh } : undefined).catch(ignoreRefusal('engines', 'detect')),
    studio().keysList().catch(ignoreRefusal('engines', 'keys list')),
  ]);
  useEnginesStore.setState((s) => ({
    isDetecting: false,
    hasDetected: s.hasDetected || agents !== undefined,
    agents: agents ?? s.agents,
    keys: keys ?? s.keys,
  }));
}

export async function testEngine(agent: AgentCatalogId): Promise<void> {
  useEnginesStore.setState((s) => ({ tests: { ...s.tests, [agent]: 'testing' } }));
  const result = await studio().enginesTest({ agent }).catch(ignoreRefusal('engines', 'test'));
  useEnginesStore.setState((s) => ({ tests: { ...s.tests, [agent]: result?.outcome ?? 'error' } }));
}

export async function testKey(slot: KeySlot): Promise<void> {
  useEnginesStore.setState((s) => ({ keyTests: { ...s.keyTests, [slot]: 'testing' } }));
  const result = await studio().keysTest({ slot }).catch(ignoreRefusal('engines', 'key test'));
  useEnginesStore.setState((s) => ({ keyTests: { ...s.keyTests, [slot]: result?.outcome ?? 'error' } }));
}

export async function saveKey(request: SaveKeyRequest): Promise<SaveKeyResult> {
  const result = await studio().keysSave(request).catch(ignoreRefusal('engines', 'key save'));
  if (result === undefined) return { ok: false, reason: 'invalid' };
  if (result.ok) useEnginesStore.setState({ keys: result.keys });
  return result;
}

export async function removeKey(slot: KeySlot): Promise<void> {
  const keys = await studio().keysRemove({ slot }).catch(ignoreRefusal('engines', 'key remove'));
  if (keys !== undefined) useEnginesStore.setState((s) => ({ keys, keyTests: { ...s.keyTests, [slot]: undefined } }));
}

export async function chooseEngine(agent: DetectedAgent, source: SetHarnessRequest['source']): Promise<void> {
  const acpAgent = agent.harness === 'acp' ? ACP_AGENT_IDS.find((id) => id === agent.id) : undefined;
  const answer = await studio()
    .settingsSetHarness({ harness: agent.harness, ...(acpAgent === undefined ? {} : { acpAgent }), source })
    .catch(ignoreRefusal('engines', 'use'));
  if (answer !== undefined) useSettingsStore.getState().apply(answer);
}
