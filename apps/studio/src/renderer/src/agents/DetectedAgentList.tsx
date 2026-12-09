import { Badge } from '@astryxdesign/core/Badge';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { AgentCatalogId, ConnectionTestOutcome, DetectedAgent } from '@studio/events';
import { t } from '@studio/i18n';
import { engineMarkIcon } from '../icons/glyphs.js';
import { engineName, statusLabel, testLabel } from './engineLabels.js';

export type EngineTestState = 'testing' | ConnectionTestOutcome;

export interface DetectedAgentListProps {
  agents: readonly DetectedAgent[];
  isSearching?: boolean;
  activeId?: AgentCatalogId;
  tests: Partial<Record<AgentCatalogId, EngineTestState>>;
  onUse: (agent: DetectedAgent) => void;
  onTest: (agent: DetectedAgent) => void;
}

const ROW = {
  borderRadius: 12,
  border: '1px solid var(--color-border-secondary)',
  padding: '10px 12px',
  minWidth: 0,
} as const;

const STATUS_VARIANT = { installed: 'success', npx: 'info', missing: 'neutral', broken: 'warning' } as const;

export function DetectedAgentList({ agents, isSearching, activeId, tests, onUse, onTest }: DetectedAgentListProps): React.JSX.Element {
  if (agents.length === 0) {
    return <Text type="supporting" color="secondary" data-testid="detected-agents-empty">{isSearching === true ? t('engines.detected.searching') : t('engines.detected.empty')}</Text>;
  }
  return (
    <VStack gap={2} width="100%" data-testid="detected-agents">
      {agents.map((agent) => {
        const test = tests[agent.id];
        const isReady = agent.status === 'installed' || agent.status === 'npx';
        const isActive = activeId === agent.id;
        return (
          <HStack key={agent.id} gap={3} vAlign="center" style={ROW} data-testid={`detected-agent-${agent.id}`} data-status={agent.status}>
            <Icon icon={engineMarkIcon(agent.id)} size="lg" color="inherit" />
            <VStack gap={0.5} align="start" style={{ flex: '1 1 0', minWidth: 0 }}>
              <Text type="body" weight="medium" color="primary">{engineName(agent.id)}</Text>
              {agent.version !== undefined && (
                <Text type="supporting" color="secondary">{t('engines.version', { version: agent.version })}</Text>
              )}
              {test !== undefined && (
                <Text type="supporting" color="secondary" data-testid={`detected-agent-test-${agent.id}`} data-outcome={test}>
                  {test === 'testing' ? t('engines.testing') : testLabel(test)}
                </Text>
              )}
            </VStack>
            <Badge label={statusLabel(agent.status)} variant={STATUS_VARIANT[agent.status]} />
            {agent.status !== 'missing' && (
              <Button
                size="sm"
                variant="secondary"
                label={t('engines.test')}
                isLoading={test === 'testing'}
                onClick={() => { onTest(agent); }}
                data-testid={`detected-agent-test-action-${agent.id}`}
              />
            )}
            {isReady && (
              <Button
                size="sm"
                variant="secondary"
                label={isActive ? t('engines.inUse') : t('engines.use')}
                isDisabled={isActive}
                onClick={() => { onUse(agent); }}
                data-testid={`detected-agent-use-${agent.id}`}
              />
            )}
          </HStack>
        );
      })}
    </VStack>
  );
}
