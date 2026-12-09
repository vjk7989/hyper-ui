import type { AgentCatalogId, HarnessId } from '@studio/events';

export interface CatalogEntry {
  id: AgentCatalogId;
  harness: HarnessId;
  bin: string;
  /** The npm package `npx -y` can run when the binary is missing; absent where npx cannot stand in for the binary. */
  npxPackage?: string;
  /** Detection only for Claude and Codex: they run through their native Harness. */
  acp?: { bin: string; args: string[] };
}

export const CATALOG: readonly CatalogEntry[] = [
  { id: 'claude', harness: 'claude', bin: 'claude' },
  { id: 'codex', harness: 'codex', bin: 'codex' },
  { id: 'gemini', harness: 'acp', bin: 'gemini', npxPackage: '@google/gemini-cli', acp: { bin: 'gemini', args: ['--experimental-acp'] } },
  { id: 'qwen', harness: 'acp', bin: 'qwen', npxPackage: '@qwen-code/qwen-code', acp: { bin: 'qwen', args: ['--acp'] } },
  { id: 'kimi', harness: 'acp', bin: 'kimi', acp: { bin: 'kimi', args: ['acp'] } },
  { id: 'opencode', harness: 'acp', bin: 'opencode', npxPackage: 'opencode-ai', acp: { bin: 'opencode', args: ['acp'] } },
  { id: 'copilot', harness: 'acp', bin: 'copilot', npxPackage: '@github/copilot', acp: { bin: 'copilot', args: ['--acp', '--stdio'] } },
  // pi-acp drives a separate `pi` binary, so only `pi` on PATH counts as installed.
  { id: 'pi', harness: 'acp', bin: 'pi', acp: { bin: 'npx', args: ['-y', 'pi-acp@0.0.31'] } },
];
