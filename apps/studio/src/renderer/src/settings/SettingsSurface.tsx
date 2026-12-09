import { useCallback, useEffect, useMemo, useState } from 'react';
import { VStack } from '@astryxdesign/core/VStack';
import type { DefaultPatch, EffortLevel, SignInHarnessId } from '@studio/events';
import { SetupDialogHost } from '../agent-setup/SetupDialogHost.js';
import { useAgentSetupStore } from '../agent-setup/store.js';
import { claudeBillingLabel } from '../agents/mapping.js';
import { agentSetupStrings } from '../agent-setup/strings.js';
import { useNotificationControls } from '../notifications/NotificationSurfaces.js';
import { useFlag } from '../flags/store.js';
import { carriesEffort, offersTipsReset, selectedDefaults, type SelectedDefaults } from './derive.js';
import { readinessByHarness } from './readiness.js';
import { SettingsSections } from './SettingsPane.js';
import type { AgentAppsRowsProps, ResetTipsRowProps } from './rows.js';
import { t } from '@studio/i18n';
import { agentAppView, openAgentSetup, refreshAgentApps, useAgentAppsStore } from '../agent/agentApps.js';
import { actionLabel, agentAppName, runAgentAppAction, statusText } from '../agent/AgentAppsDialogHost.js';
import { useSettingsStore } from './store.js';
import { chooseEngine, detectEngines, removeKey, saveKey, testEngine, testKey, useEnginesStore } from '../agent/engines.js';
import type { EnginesSectionProps } from './EnginesSection.js';
import { ExperimentalPane, SettingsNavigation, type SettingsPaneId } from './ExperimentalPane.js';

export function redetectForSetup(harness: SignInHarnessId): void {
  const { claude, tapClaude, tapCodex } = useAgentSetupStore.getState();
  if (harness === 'claude' && (claude.status === 'signing-in' || claude.status === 'awaiting-code')) return;
  void (harness === 'claude' ? tapClaude('settings') : tapCodex());
}

export type SetDefault = (harness: SignInHarnessId, patch: DefaultPatch) => void | Promise<void>;

/** A model that cannot carry the stored effort clears it in the same write: the disabled effort row cannot. */
export function pickDefaultModel(setDefault: SetDefault, harness: SignInHarnessId, selected: SelectedDefaults, value: string | null): void {
  const carries = carriesEffort(selected.options, value, selected.effort);
  void setDefault(harness, { model: value, ...(carries ? {} : { effort: null }) });
}

function pickDefaultEffort(setDefault: SetDefault, harness: SignInHarnessId, value: EffortLevel | null): void {
  void setDefault(harness, { effort: value });
}

export function SettingsSurface(): React.JSX.Element {
  const notifications = useNotificationControls();
  const analyticsEnabled = useSettingsStore((state) => state.analyticsEnabled);
  const telemetryConsent = useSettingsStore((state) => state.telemetryConsent);
  const setAnalytics = useSettingsStore((state) => state.setAnalytics);
  const isAnalyticsSaving = useSettingsStore((state) => state.isAnalyticsSaving);
  const analyticsSaveFailed = useSettingsStore((state) => state.analyticsSaveFailed);
  const [pane, setPane] = useState<SettingsPaneId>('general');
  const codeEnabled = useSettingsStore((state) => state.experimentalCodePanel);
  const setCodePanel = useSettingsStore((state) => state.setCodePanel);
  const isSaving = useSettingsStore((state) => state.isCodePanelSaving);
  const saveFailed = useSettingsStore((state) => state.codePanelSaveFailed);
  const defaultHarness = useSettingsStore((s) => s.harness);
  const harness = defaultHarness === 'acp' ? undefined : defaultHarness;
  const acpAgent = useSettingsStore((s) => s.acpAgent);
  const setHarness = useSettingsStore((s) => s.setHarness);
  const defaults = useSettingsStore((s) => s.defaults);
  const setDefault = useSettingsStore((s) => s.setDefault);
  const claudeStatus = useAgentSetupStore((s) => s.claude.status);
  const claudeDetail = useAgentSetupStore((s) => s.claude.detail);
  const claudePlan = useAgentSetupStore((s) => s.claude.plan ?? s.claudeSettled?.plan);
  const codexStatus = useAgentSetupStore((s) => s.codex.status);
  const readiness = useMemo(
    () => readinessByHarness(claudeStatus, codexStatus, claudeDetail),
    [claudeStatus, codexStatus, claudeDetail],
  );
  const selected = useMemo(() => (harness === undefined ? undefined : selectedDefaults(defaults, harness)), [defaults, harness]);
  const [open, setOpen] = useState<SignInHarnessId | null>(null);
  const resetTips = useSettingsStore((s) => s.resetTips);
  const isTipsResetOffered = offersTipsReset({ promptTip: useFlag('prompt-tip'), inviteTip: useFlag('invite-tip'), blankFirstMoment: useFlag('blank-first-moment') });
  const [tipsState, setTipsState] = useState<ResetTipsRowProps['state']>('idle');
  const onResetTips = useCallback((): void => {
    setTipsState('resetting');
    resetTips().then(() => setTipsState('done'), () => setTipsState('failed'));
  }, [resetTips]);

  const onAgentChange = useCallback(
    (agent: SignInHarnessId): void => {
      void setHarness(agent);
    },
    [setHarness],
  );
  const onSetUp = useCallback((harness: SignInHarnessId): void => {
    setOpen(harness);
    redetectForSetup(harness);
  }, []);
  const close = useCallback((): void => setOpen(null), []);

  const isAgentSetupOn = useFlag('outsideAgentSetup');
  const agentApps = useAgentAppsSettings(isAgentSetupOn);

  const models = harness === undefined || selected === undefined ? undefined : {
    value: selected.model,
    options: selected.options,
    onChange: (value: string | null): void => pickDefaultModel(setDefault, harness, selected, value),
  };
  const effort = harness === undefined || selected === undefined ? undefined : {
    value: selected.effort,
    levels: selected.levels,
    onChange: (value: EffortLevel | null): void => pickDefaultEffort(setDefault, harness, value),
  };
  const engines = useEnginesSection(defaultHarness === 'acp' ? acpAgent : defaultHarness);

  return (
    <VStack gap={6}>
      <SettingsNavigation value={pane} onChange={setPane} />
      {pane === 'experimental' ? (
        <ExperimentalPane value={codeEnabled} onChange={(enabled) => void setCodePanel(enabled)} isSaving={isSaving} saveFailed={saveFailed} />
      ) : <SettingsSections
        {...(harness === undefined ? {} : { agent: harness })}
        notifications={notifications}
        analytics={{ consent: telemetryConsent, value: analyticsEnabled, onChange: (enabled) => void setAnalytics(enabled), isSaving: isAnalyticsSaving, saveFailed: analyticsSaveFailed }}
        readiness={readiness}
        billingLabel={claudePlan === undefined ? undefined : claudeBillingLabel(claudePlan, agentSetupStrings())}
        onAgentChange={onAgentChange}
        onSetUp={onSetUp}
        {...(models === undefined ? {} : { models })}
        {...(effort === undefined ? {} : { effort })}
        engines={engines}
        {...(isTipsResetOffered ? { tips: { state: tipsState, onReset: onResetTips } } : {})}
        {...(agentApps === undefined ? {} : { agentApps })}
      />}
      {open === null ? null : (
        <SetupDialogHost
          key={open}
          harness={open}
          entryPoint="settings"
          onClose={close}
          onSwitchHarness={() => onSetUp(open === 'claude' ? 'codex' : 'claude')}
        />
      )}
    </VStack>
  );
}

function useEnginesSection(activeId: EnginesSectionProps['activeId']): EnginesSectionProps {
  const agents = useEnginesStore((s) => s.agents);
  const keys = useEnginesStore((s) => s.keys);
  const tests = useEnginesStore((s) => s.tests);
  const keyTests = useEnginesStore((s) => s.keyTests);
  const isDetecting = useEnginesStore((s) => s.isDetecting);
  useEffect(() => {
    if (!useEnginesStore.getState().hasDetected) void detectEngines();
  }, []);
  return {
    agents,
    keys,
    ...(activeId === undefined ? {} : { activeId }),
    tests,
    keyTests,
    isDetecting,
    onRefresh: () => void detectEngines(true),
    onUse: (agent) => void chooseEngine(agent, 'settings'),
    onTest: (agent) => void testEngine(agent.id),
    onTestKey: (slot) => void testKey(slot),
    onRemoveKey: (slot) => void removeKey(slot),
    onSaveKey: saveKey,
  };
}

function useAgentAppsSettings(isOn: boolean): AgentAppsRowsProps | undefined {
  const rows = useAgentAppsStore((state) => state.rows);
  const busy = useAgentAppsStore((state) => state.busy);
  const failures = useAgentAppsStore((state) => state.failures);
  const reached = useAgentAppsStore((state) => state.reached);
  const arrived = useAgentAppsStore((state) => state.arrived);
  const connectedHere = useAgentAppsStore((state) => state.connectedHere);
  useEffect(() => {
    if (isOn) void refreshAgentApps();
  }, [isOn]);
  if (!isOn) return undefined;
  const shown = rows.filter((row) => row.entry !== 'none' || failures[row.id] !== undefined).map((row) => agentAppView(row, { busy, failures, reached, arrived, connectedHere }));
  return {
    rows: shown.map((view) => ({
      id: view.id,
      name: agentAppName(view.id),
      status: statusText(view.status),
      ...(view.action === undefined ? {} : { action: { label: actionLabel(view.action), isBusy: view.isBusy, onPress: () => runAgentAppAction(view) } }),
    })),
    connectLabel: t('settings.agentApps.connect'),
    connectButton: t('onboarding.agentApps.connect'),
    onConnect: () => openAgentSetup({ entryPoint: 'settings' }),
  };
}
