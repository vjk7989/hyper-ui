import { useCallback, useEffect, useState } from 'react';
import { HStack, VStack } from '@astryxdesign/core/Layout';
import type { DetectedAgent, HarnessId, SignInHarnessId, SetupEntryPoint } from '@studio/events';
import { Button } from '@astryxdesign/core/Button';
import { Icon } from '@astryxdesign/core/Icon';
import { AgentAppsSection, HarnessTile, type AgentAppsSectionProps } from '@studio/onboarding-ui';
import { Text } from '@astryxdesign/core/Text';
import { t } from '@studio/i18n';
import { markFor } from '@studio/onboarding-ui/state';
import { OnboardingAccount, OnboardingDisplayHeading, OnboardingFooter, OnboardingHeading } from '../onboarding/OnboardingParts.js';
import { OnboardingShell } from '../onboarding/OnboardingShell.js';
import { canContinue, skipsDetectedSetup } from './gate.js';
import { sendTelemetry } from '../canvas/telemetry.js';
import { TILE_GLYPHS } from './glyphs.js';
import { claudeTileState, codexTileState } from '../agents/mapping.js';
import { SetupDialogHost, setupStrings } from './SetupDialogHost.js';
import { useAgentSetupStore, type AgentSetupState } from './store.js';
import { useSettingsStore } from '../settings/store.js';
import { useFlag } from '../flags/store.js';
import { hasAgentApp, openAgentSetup, refreshAgentApps, setUpAgentApps, useAgentAppsStore } from '../agent/agentApps.js';
import { AiProvidersIcon, CheckIcon } from '../icons/glyphs.js';
import { ApiKeyForm, type ApiKeyFormProps } from '../agents/ApiKeyForm.js';
import { DetectedAgentList, type DetectedAgentListProps } from '../agents/DetectedAgentList.js';
import { chooseEngine, detectEngines, saveKey, testEngine, useEnginesStore } from '../agent/engines.js';
import { agentAppGlyph } from '../agent/AgentAppsDialogHost.js';
import type { AgentAppId } from '@studio/events';

const MARK_GROUPS: readonly (readonly [AgentAppId, ...AgentAppId[]])[] = [['claude-code', 'claude-desktop'], ['codex'], ['antigravity']];

export type ConnectFacts = Pick<AgentSetupState, 'claude' | 'claudeSettled' | 'codex' | 'codexSignInAttempted' | 'touched'>;

interface ConnectFooterProps {
  hasBack?: boolean;
  onBack?: () => void;
  onSkip?: () => void;
}

export interface ConnectStepViewProps extends ConnectFooterProps {
  facts: ConnectFacts;
  isContinueEnabled: boolean;
  onTap: (harness: SignInHarnessId) => void;
  onContinue: (preferred?: HarnessId) => void;
  aside?: React.ReactNode;
  preferred?: SignInHarnessId;
  onMakePreferred?: (harness: SignInHarnessId) => void;
  /** Splits the step into subscriptions and agent apps; absent, the step offers subscriptions alone. */
  agentApps?: Omit<AgentAppsSectionProps, 'title' | 'buttonLabel'>;
  /** Detected command-line agents and the API key form; absent, the step offers sign-in alone. */
  engines?: EngineChoicesProps;
}

interface EngineChoicesProps extends Omit<DetectedAgentListProps, 'activeId'> {
  onSaveKey: ApiKeyFormProps['onSave'];
}

/** OpenCode stays listed when missing: it is the agent the step names. Every other command-line agent shows only once found. */
function shownEngines(agents: readonly DetectedAgent[]): DetectedAgent[] {
  return agents.filter((agent) => agent.id !== 'claude' && agent.id !== 'codex' && (agent.status !== 'missing' || agent.id === 'opencode'));
}

function EngineChoices({ agents, isSearching, tests, onUse, onTest, onSaveKey }: EngineChoicesProps): React.JSX.Element {
  const [isKeyFormOpen, setKeyFormOpen] = useState(false);
  return (
    <VStack width="100%" gap={6} data-testid="onboarding-engines">
      <VStack width="100%" gap={2}>
        <SectionLabel>{t('onboarding.agents.detected')}</SectionLabel>
        <DetectedAgentList agents={shownEngines(agents)} isSearching={isSearching} tests={tests} onUse={onUse} onTest={onTest} />
      </VStack>
      <VStack width="100%" gap={3} data-testid="onboarding-other-providers">
        <HStack width="100%" gap={3} align="center" style={{ border: '0.5px solid var(--color-border)', borderRadius: 12, padding: '10px 12px' }}>
          <Icon icon={AiProvidersIcon} size="lg" color="inherit" />
          <Text type="body" weight="medium" color="primary" style={{ flex: '1 1 0', minWidth: 0 }}>{t('onboarding.agents.other')}</Text>
          <Button size="sm" variant="secondary" label={t('settings.engines.addKey')} onClick={() => { setKeyFormOpen((open) => !open); }} data-testid="onboarding-other-providers-action" />
        </HStack>
        {isKeyFormOpen && <ApiKeyForm onSave={onSaveKey} />}
      </VStack>
    </VStack>
  );
}

function SectionLabel({ children }: { children: string }): React.JSX.Element {
  return <Text type="supporting" weight="medium" color="secondary">{children}</Text>;
}

export function ConnectStepView({ facts, isContinueEnabled: enabled, onTap, onContinue, hasBack = false, onBack, onSkip, aside, preferred, onMakePreferred, agentApps, engines }: ConnectStepViewProps): React.JSX.Element {
  const strings = setupStrings().ui;
  const split = aside !== undefined;
  const claudeTile = claudeTileState(facts);
  const codexTile = codexTileState(facts);
  const hasChoice = [claudeTile, codexTile].filter((tile) => markFor(tile) === 'connected').length > 1;
  const preference = (harness: SignInHarnessId): { isPreferred?: boolean; onMakePreferred?: () => void } =>
    !split || !hasChoice ? {} : { isPreferred: preferred === harness, ...(onMakePreferred ? { onMakePreferred: () => onMakePreferred(harness) } : {}) };
  return (
    <OnboardingShell data-testid="onboarding-agents" aside={aside} headerEnd={split ? <OnboardingAccount /> : undefined}>
      <VStack width="100%" gap={8} align="start">
        {split
          ? <OnboardingDisplayHeading title="onboarding.agents.title" {...(agentApps === undefined ? { subtitle: 'onboarding.agents.subtitle' as const } : {})} />
          : <OnboardingHeading title="onboarding.agents.title" subtitle="onboarding.agents.subtitle" />}
        {split && agentApps !== undefined ? (
          <VStack width="100%" gap={6}>
            <VStack width="100%" gap={2}>
              <SectionLabel>{t('onboarding.agents.subscriptions')}</SectionLabel>
              <HStack width="100%" align="stretch" data-testid="onboarding-agent-row" gap={0} style={{ flexDirection: 'column', border: '0.5px solid var(--color-border)', borderRadius: 12, overflow: 'hidden' }}>
                <HarnessTile tile={claudeTile} strings={strings} glyphs={TILE_GLYPHS} onSelect={() => onTap('claude')} {...preference('claude')} layout="row" testId="onboarding-tile-claude" />
                <HarnessTile tile={codexTile} strings={strings} glyphs={TILE_GLYPHS} onSelect={() => onTap('codex')} {...preference('codex')} layout="row" hasDivider testId="onboarding-tile-codex" />
              </HStack>
            </VStack>
            <VStack width="100%" gap={2}>
              <SectionLabel>{t('onboarding.agents.agentApps')}</SectionLabel>
              <AgentAppsSection {...agentApps} title={t('onboarding.agentApps.title')} buttonLabel={t(agentApps.isConnected ? 'onboarding.agents.manage' : 'onboarding.agentApps.connect')} />
            </VStack>
          </VStack>
        ) : (
          <HStack width="100%" align="stretch" data-testid="onboarding-agent-row"
            gap={split ? 0 : 2}
            style={split ? { flexDirection: 'column', border: '0.5px solid var(--color-border)', borderRadius: 12, overflow: 'hidden' } : undefined}>
            <HarnessTile tile={claudeTile} strings={strings} glyphs={TILE_GLYPHS} onSelect={() => onTap('claude')} {...preference('claude')} layout={split ? 'row' : 'tile'} testId="onboarding-tile-claude" />
            <HarnessTile tile={codexTile} strings={strings} glyphs={TILE_GLYPHS} onSelect={() => onTap('codex')} {...preference('codex')} layout={split ? 'row' : 'tile'} hasDivider={split} testId="onboarding-tile-codex" />
          </HStack>
        )}
        {engines !== undefined && <EngineChoices {...engines} />}
      </VStack>
      <OnboardingFooter
        hasBack={hasBack}
        {...(onBack === undefined ? {} : { onBack })}
        {...(onSkip === undefined ? {} : { onSkip })}
        isContinueEnabled={enabled}
        onContinue={onContinue}
      />
    </OnboardingShell>
  );
}

export interface ConnectStepProps extends ConnectFooterProps {
  entryPoint: SetupEntryPoint;
  onContinue: (preferred?: HarnessId) => void;
  aside?: React.ReactNode;
}

export function ConnectStep({ entryPoint, onContinue, hasBack, onBack, onSkip, aside }: ConnectStepProps): React.JSX.Element {
  const claude = useAgentSetupStore((s) => s.claude);
  const claudeSettled = useAgentSetupStore((s) => s.claudeSettled);
  const codex = useAgentSetupStore((s) => s.codex);
  const codexSignInAttempted = useAgentSetupStore((s) => s.codexSignInAttempted);
  const touched = useAgentSetupStore((s) => s.touched);
  const [open, setOpen] = useState<SignInHarnessId | null>(null);
  const [first, setFirst] = useState<SignInHarnessId | undefined>(undefined);
  const savedPreferred = useSettingsStore((s) => s.isPrimed ? s.harness : undefined);
  const setPreferred = useSettingsStore((s) => s.setHarness);

  const tap = useCallback(
    (harness: SignInHarnessId): void => {
      if (skipsDetectedSetup(useAgentSetupStore.getState(), harness)) sendTelemetry({ event: 'agent_setup_skipped', properties: { provider: harness, entry_point: entryPoint } });
      setOpen(harness);
      const { tapClaude, tapCodex } = useAgentSetupStore.getState();
      void (harness === 'claude' ? tapClaude(entryPoint) : tapCodex());
    },
    [entryPoint],
  );
  const close = useCallback((): void => setOpen(null), []);

  const facts: ConnectFacts = { claude, claudeSettled, codex, codexSignInAttempted, touched };
  const connected = (['claude', 'codex'] as const).filter((harness) => markFor(harness === 'claude' ? claudeTileState(facts) : codexTileState(facts)) === 'connected');
  const firstConnected = connected[0];
  useEffect(() => {
    if (first === undefined && firstConnected !== undefined) setFirst(firstConnected);
  }, [first, firstConnected]);
  const savedSignIn = savedPreferred === 'acp' ? undefined : savedPreferred;
  const preferred = savedSignIn !== undefined && connected.includes(savedSignIn) ? savedSignIn : first !== undefined && connected.includes(first) ? first : firstConnected;
  const isAgentSetupOn = useFlag('outsideAgentSetup');
  const appRows = useAgentAppsStore((s) => s.rows);
  const arrived = useAgentAppsStore((s) => s.arrived);
  const hasApp = useAgentAppsStore((s) => hasAgentApp(s));
  useEffect(() => {
    if (isAgentSetupOn) void refreshAgentApps();
  }, [isAgentSetupOn]);
  const detectedAgents = useEnginesStore((s) => s.agents);
  const tests = useEnginesStore((s) => s.tests);
  const isSearching = useEnginesStore((s) => s.isDetecting || !s.hasDetected);
  useEffect(() => {
    if (!useEnginesStore.getState().hasDetected) void detectEngines();
  }, []);
  const apps = setUpAgentApps(appRows);
  const agentApps = isAgentSetupOn
    ? {
        marks: MARK_GROUPS.map((group) => {
          const tone = group.some((id) => arrived.includes(id)) ? 'live' as const : group.some((id) => apps.includes(id)) ? 'done' as const : undefined;
          return { glyph: agentAppGlyph(group[0]), ...(tone === undefined ? {} : { tone }) };
        }),
        isConnected: apps.length > 0,
        onPress: () => openAgentSetup({ entryPoint: 'onboarding' }),
        doneGlyph: <Icon icon={CheckIcon} size="sm" color="inherit" />,
      }
    : undefined;
  return (
    <>
      <ConnectStepView
        facts={facts}
        isContinueEnabled={canContinue(facts) || (isAgentSetupOn && hasApp)}
        onTap={tap}
        onContinue={() => onContinue(preferred)}
        aside={aside}
        engines={{
          agents: detectedAgents,
          isSearching,
          tests,
          onUse: (agent) => { void chooseEngine(agent, 'onboarding').then(() => { onContinue(agent.harness); }); },
          onTest: (agent) => { void testEngine(agent.id); },
          onSaveKey: saveKey,
        }}
        {...(preferred === undefined ? {} : { preferred })}
        onMakePreferred={(harness) => {
          void setPreferred(harness, 'onboarding');
        }}
        {...(hasBack === undefined ? {} : { hasBack })}
        {...(onBack === undefined ? {} : { onBack })}
        {...(onSkip === undefined ? {} : { onSkip })}
        {...(agentApps === undefined ? {} : { agentApps })}
      />
      {open === null ? null : (
        <SetupDialogHost
          key={open}
          harness={open}
          entryPoint={entryPoint}
          onClose={close}
          onSwitchHarness={() => tap(open === 'claude' ? 'codex' : 'claude')}
        />
      )}
    </>
  );
}
