export const UI_DECLARATION = `type Target = string | { text: string };
type Surface = 'chrome' | 'tab';
declare const ui: {
  snapshot(surface?: Surface): Promise<unknown>;
  click(target: Target): Promise<void>;
  type(target: Target, text: string): Promise<void>;
  press(key: string, modifiers?: string[]): Promise<void>;
  waitFor(target: Target | number, timeoutMs?: number): Promise<void>;
  text(target?: Target): Promise<string>;
  screenshot(surface?: Surface): Promise<{ width: number; height: number }>;
  errors(since?: number): Promise<unknown[]>;
  tabs(): Promise<unknown>;
  activeTab(): Promise<unknown>;
};`;
