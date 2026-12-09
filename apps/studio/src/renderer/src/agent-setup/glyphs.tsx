import { Icon, type IconType } from '@astryxdesign/core/Icon';
import type { CardGlyphs, TileGlyphs } from '@studio/onboarding-ui';
import { Star } from 'lucide-react';
import {
  AiProvidersIcon,
  ClaudeMarkIcon,
  CloudDownloadIcon,
  ConsoleIcon,
  GlyphLoadingCircle,
  OpenAiMarkIcon,
  OpenCodeMarkIcon,
  SubscriptionTickIcon,
  WarningTriangleIcon,
  WindowGlyph,
} from '../icons/glyphs.js';

const glyph = (icon: IconType, size: 'sm' | 'md' = 'md'): React.ReactNode => <Icon icon={icon} size={size} color="inherit" />;

// The icon's ring is static; the keyframe in styles.css turns it.
const SPIN = { display: 'flex', animation: 'frame-reload-turn 900ms linear infinite' } as const;

export const TILE_GLYPHS: TileGlyphs = {
  claude: glyph(ClaudeMarkIcon),
  codex: glyph(OpenAiMarkIcon),
  opencode: glyph(OpenCodeMarkIcon),
  other: glyph(AiProvidersIcon),
  star: <Star size={16} strokeWidth={1.5} />,
  starFilled: <Star size={16} strokeWidth={1.5} fill="currentColor" />,
  spinner: (
    <span style={SPIN}>
      <GlyphLoadingCircle size={14} />
    </span>
  ),
};

export const CARD_GLYPHS: CardGlyphs = {
  claude: glyph(ClaudeMarkIcon, 'sm'),
  codex: glyph(OpenAiMarkIcon, 'sm'),
  spinner: (
    <span style={SPIN}>
      <GlyphLoadingCircle width={18} height={18} />
    </span>
  ),
  browser: glyph(WindowGlyph, 'sm'),
  check: glyph(SubscriptionTickIcon, 'sm'),
  warning: glyph(WarningTriangleIcon, 'sm'),
  console: glyph(ConsoleIcon, 'sm'),
  download: glyph(CloudDownloadIcon, 'sm'),
};
