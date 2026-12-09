import { Globe, Mail } from 'lucide-react';
import { GithubIcon } from '../icons/glyphs.js';
import type { SignInMethod } from './useAccountAction.js';

const MARK = {
  display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  width: 20, height: 20, pointerEvents: 'none',
} as const;
/** `flexShrink`, or the box negotiates the glyph back down to its own 20px (ONL-2821). */
const GLYPH = { width: 20, height: 20, flexShrink: 0 } as const;

export function SignInIcon({ method }: { method: SignInMethod }): React.JSX.Element {
  return <span style={MARK} data-testid="account-mark">
    {method === 'google' ? <Globe aria-hidden="true" size="20px" strokeWidth={1.5} style={GLYPH} />
      : method === 'github' ? <GithubIcon aria-hidden="true" style={GLYPH} />
        : <Mail aria-hidden="true" size="20px" strokeWidth={1.5} style={GLYPH} />}
  </span>;
}
