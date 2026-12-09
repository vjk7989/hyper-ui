import type { SVGProps } from 'react';
import { t } from '@studio/i18n';
import { OnlookMark } from './OnlookMark.js';

/** Sized by height only: `textLength` pins the text to the viewBox, so the lockup keeps its proportions in any font. */
export function OnlookWordmark(props: SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg
      height={14}
      viewBox="0 0 244 48"
      fill="currentColor"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <OnlookMark x={0} y={0} width={41} height={48} />
      <text
        x={54}
        y={36}
        fontFamily="inherit"
        fontSize={38}
        fontWeight={600}
        textLength={190}
        lengthAdjust="spacingAndGlyphs"
      >
        {t('app.name')}
      </text>
    </svg>
  );
}
