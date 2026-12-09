import type { AgentCatalogId, ConnectionTestOutcome, DetectedAgent, KeyKind } from '@studio/events';
import { t } from '@studio/i18n';

export function engineName(id: AgentCatalogId): string {
  switch (id) {
    case 'claude': return t('agent.name.claude');
    case 'codex': return t('agent.name.codex');
    case 'gemini': return t('agent.name.gemini');
    case 'qwen': return t('agent.name.qwen');
    case 'kimi': return t('agent.name.kimi');
    case 'opencode': return t('agent.name.opencode');
    case 'copilot': return t('agent.name.copilot');
    case 'pi': return t('agent.name.pi');
  }
}

export function statusLabel(status: DetectedAgent['status']): string {
  switch (status) {
    case 'installed': return t('engines.status.installed');
    case 'npx': return t('engines.status.npx');
    case 'missing': return t('engines.status.missing');
    case 'broken': return t('engines.status.broken');
  }
}

export function testLabel(outcome: ConnectionTestOutcome): string {
  switch (outcome) {
    case 'ok': return t('engines.test.ok');
    case 'missing': return t('engines.test.missing');
    case 'auth': return t('engines.test.auth');
    case 'unreachable': return t('engines.test.unreachable');
    case 'timeout': return t('engines.test.timeout');
    case 'model-not-found': return t('engines.test.modelNotFound');
    case 'error': return t('engines.test.error');
  }
}

export function kindLabel(kind: KeyKind): string {
  switch (kind) {
    case 'anthropic': return t('engines.kind.anthropic');
    case 'anthropic-compatible': return t('engines.kind.anthropicCompatible');
    case 'openai': return t('engines.kind.openai');
    case 'openai-compatible': return t('engines.kind.openaiCompatible');
    case 'gemini': return t('engines.kind.gemini');
  }
}
