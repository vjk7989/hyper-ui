import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { AgentCatalogId, DetectedAgent, KeySlot, KeySummary, SaveKeyRequest, SaveKeyResult } from '@studio/events';
import { t } from '@studio/i18n';
import { ApiKeyForm } from '../agents/ApiKeyForm.js';
import { DetectedAgentList, type EngineTestState } from '../agents/DetectedAgentList.js';
import { engineName, kindLabel, testLabel } from '../agents/engineLabels.js';

export interface EnginesSectionProps {
  agents: readonly DetectedAgent[];
  keys: readonly KeySummary[];
  activeId?: AgentCatalogId;
  tests: Partial<Record<AgentCatalogId, EngineTestState>>;
  keyTests: Partial<Record<KeySlot, EngineTestState>>;
  isDetecting: boolean;
  onRefresh: () => void;
  onUse: (agent: DetectedAgent) => void;
  onTest: (agent: DetectedAgent) => void;
  onTestKey: (slot: KeySlot) => void;
  onRemoveKey: (slot: KeySlot) => void;
  onSaveKey: (request: SaveKeyRequest) => Promise<SaveKeyResult>;
}

const ROW = {
  borderRadius: 12,
  border: '1px solid var(--color-border-secondary)',
  padding: '10px 12px',
  minWidth: 0,
} as const;

export function EnginesSection({ agents, keys, activeId, tests, keyTests, isDetecting, onRefresh, onUse, onTest, onTestKey, onRemoveKey, onSaveKey }: EnginesSectionProps): React.JSX.Element {
  return (
    <VStack gap={4} width="100%" style={{ padding: 16 }} data-testid="settings-engines">
      <VStack gap={2} width="100%">
        <HStack justify="end">
          <Button size="sm" variant="secondary" label={t('settings.engines.refresh')} isLoading={isDetecting} onClick={onRefresh} data-testid="settings-engines-refresh" />
        </HStack>
        <DetectedAgentList agents={agents} isSearching={isDetecting} {...(activeId === undefined ? {} : { activeId })} tests={tests} onUse={onUse} onTest={onTest} />
      </VStack>
      <VStack gap={2} width="100%">
        <Text type="body" weight="medium" color="primary">{t('settings.engines.keysTitle')}</Text>
        {keys.map((key) => {
          const test = keyTests[key.slot];
          return (
            <VStack key={key.slot} gap={1.5} align="start" style={ROW} data-testid={`settings-key-${key.slot}`}>
              <HStack gap={3} vAlign="center" width="100%">
                <VStack gap={0.5} align="start" style={{ flex: '1 1 0', minWidth: 0 }}>
                  <Text type="body" weight="medium" color="primary">{engineName(key.slot)}</Text>
                  <Text type="supporting" color="secondary">{kindLabel(key.kind)}</Text>
                  <Text type="supporting" color="secondary">{key.hint}</Text>
                  {key.baseUrl !== undefined && <Text type="supporting" color="secondary">{key.baseUrl}</Text>}
                  {key.model !== undefined && <Text type="supporting" color="secondary">{key.model}</Text>}
                  {test !== undefined && (
                    <Badge label={test === 'testing' ? t('engines.testing') : testLabel(test)} variant={test === 'ok' ? 'success' : 'neutral'} data-testid={`settings-key-test-${key.slot}`} />
                  )}
                </VStack>
                <Button size="sm" variant="secondary" label={t('engines.test')} isLoading={test === 'testing'} onClick={() => { onTestKey(key.slot); }} data-testid={`settings-key-test-action-${key.slot}`} />
                <Button size="sm" variant="secondary" label={t('settings.engines.removeKey')} onClick={() => { onRemoveKey(key.slot); }} data-testid={`settings-key-remove-${key.slot}`} />
              </HStack>
              {key.slot === 'claude' && <Text type="supporting" color="secondary">{t('engines.key.claudeReplaces')}</Text>}
            </VStack>
          );
        })}
        <Text type="supporting" color="secondary">{t('settings.engines.addKey')}</Text>
        <ApiKeyForm onSave={onSaveKey} />
      </VStack>
    </VStack>
  );
}
