import type { SignInHarnessId } from '@studio/events';
import type {
  ChatGptSetupStateId,
  ClaudeSetupStateId,
  SetupAction,
} from './state.js';

export interface PerHarnessCopy {
  claude: Record<ClaudeSetupStateId, string>;
  codex: Record<ChatGptSetupStateId, string>;
}

/** `{percent}`, `{email}` and `{plan}` are templates. */
export interface OnboardingUiStrings {
  harnessName: Record<SignInHarnessId, string>;
  setUp: Record<SignInHarnessId, string>;
  subscription: Record<SignInHarnessId, string>;
  manage: string;
  preferred: string;
  makePreferred: string;
  defaultTooltip: string;
  makeDefaultTooltip: string;
  tileLine: PerHarnessCopy;
  dialogTitle: PerHarnessCopy;
  dialogTitleNoEmail: string;
  dialogBody: PerHarnessCopy;
  dialogHeader: Record<SignInHarnessId, string>;
  action: Record<SetupAction, string>;
  chatLine: Record<SignInHarnessId, string>;
  chatSignedIn: string;
  chatSignedInNoEmail: string;
  /** The sign-in notice over the composer (ONL-2973). */
  chatNotice: { signedOutBody: string; notNow: string };
  browserDefault: string;
  signInWith: string;
  chooseBrowser: string;
  runtimeMissingTitle: string;
  runtimeMissingBody: string;
  mark: { attention: string; connected: string };
  /** The other agent's card on a failed sheet, keyed by the agent it offers (ONL-2903). */
  otherAgent: {
    label: Record<SignInHarnessId, string>;
    needs: Record<SignInHarnessId, string>;
    ready: Record<SignInHarnessId, string>;
    setUp: string;
    use: string;
  };
}

export { fill } from '@studio/chat-ui';

export type CopyState = { harness: 'claude'; state: ClaudeSetupStateId } | { harness: 'codex'; state: ChatGptSetupStateId };

export function pickCopy(copy: PerHarnessCopy, state: CopyState): string {
  return state.harness === 'claude' ? copy.claude[state.state] : copy.codex[state.state];
}
