import type { SVGProps } from 'react';

export function OnlookMark(props: SVGProps<SVGSVGElement>): React.JSX.Element {
  return (
    <svg
      width={20}
      height={20}
      viewBox="280 210 700 820"
      fill="none"
      stroke="currentColor"
      strokeWidth={44}
      strokeLinejoin="round"
      strokeLinecap="round"
      xmlns="http://www.w3.org/2000/svg"
      {...props}
    >
      <path d="M318 385Q318 360 339 347L494 247Q527 228 527 268L527 855Q527 870 513 880L352 988Q318 1005 318 970Z" />
      <path d="M527 362L436 421Q420 431 420 450L420 800Q420 818 436 828L513 880" />
      <g transform="translate(418 0)">
        <path d="M318 385Q318 360 339 347L494 247Q527 228 527 268L527 855Q527 870 513 880L352 988Q318 1005 318 970Z" />
        <path d="M527 362L436 421Q420 431 420 450L420 800Q420 818 436 828L513 880" />
      </g>
      <rect x="557" y="541" width="146" height="151" rx="22" />
    </svg>
  );
}
