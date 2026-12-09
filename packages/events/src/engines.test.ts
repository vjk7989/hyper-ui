import { describe, expect, it } from 'bun:test';
import { keySlotFor } from './engines.js';

describe('keySlotFor', () => {
  it('puts each fixed kind in its own slot', () => {
    expect(['anthropic', 'anthropic-compatible', 'openai', 'gemini'].map((kind) => keySlotFor(kind as never))).toEqual(['claude', 'claude', 'codex', 'gemini']);
  });

  it('gives openai-compatible to opencode by default and to pi only when pi is named', () => {
    expect([keySlotFor('openai-compatible'), keySlotFor('openai-compatible', 'opencode'), keySlotFor('openai-compatible', 'pi')]).toEqual(['opencode', 'opencode', 'pi']);
  });

  it('ignores the engine for every other kind', () => {
    expect(keySlotFor('openai', 'pi')).toBe('codex');
  });
});
