import { BRAND_LINKS, MENU_ACCELERATORS, type ReportLane } from '@studio/events';

export interface HelpItem {
  readonly labelKey: 'menu.help.reportProblem' | 'menu.help.shareIdea';
  readonly lane: ReportLane;
  readonly accelerator?: string;
}

export const HELP_ITEMS: readonly HelpItem[] = [
  {
    labelKey: 'menu.help.reportProblem',
    lane: 'bug',
    accelerator: MENU_ACCELERATORS.report.key,
  },
  { labelKey: 'menu.help.shareIdea', lane: 'feature' },
];

export interface BrandHelpItem {
  readonly labelKey: 'rail.help.pavii' | 'rail.help.hyper0x' | 'rail.help.buckleson';
  readonly url: string;
}

export const BRAND_HELP_ITEMS: readonly BrandHelpItem[] = [
  { labelKey: 'rail.help.pavii', url: BRAND_LINKS.pavii },
  { labelKey: 'rail.help.hyper0x', url: BRAND_LINKS.hyper0x },
  { labelKey: 'rail.help.buckleson', url: BRAND_LINKS.buckleson },
];
