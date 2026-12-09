import { describe, expect, it } from 'bun:test';
import { t } from '@studio/i18n';
import { chatStrings } from './chatStrings.js';

describe('chat strings for an acp chat', () => {
  it('name the acp agent, never Claude, wherever the agent is named', () => {
    const strings = chatStrings('Gemini CLI', 'acp', false);
    expect([strings.approvalPrompt, strings.failure.crashTitle, strings.errorReason.api_error].every((line) => line.includes('Gemini CLI'))).toBe(true);
    expect(JSON.stringify([strings.approvalPrompt, strings.failure, strings.errorReason])).not.toContain(t('agent.name.claude'));
  });
});
