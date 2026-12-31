import type { ReactNode } from 'react';
import { awayFromLight } from '@/design-system';
import { PaperSheet } from './PaperSheet';

const TILE = 'M12 1H40A11 11 0 0 1 51 12V40A11 11 0 0 1 40 51H12A11 11 0 0 1 1 40V12A11 11 0 0 1 12 1z';
const CREAM = '#FFF3D9';
const ROSE = '#FF9DB4';
const VIOLET = '#5B3F86';

const cast = (opacity: number, distance = 1.6) => ({ opacity, ...awayFromLight(distance, distance) });

function Person({ x, y, size, color }: { readonly x: number; readonly y: number; readonly size: number; readonly color: string }) {
  const d = 'M-9 15V12Q-9 4 0 4T9 12V15Q9 17 7 17H-7Q-9 17-9 15zM-5.5-3A5.5 5.5 0 1 0 5.5-3A5.5 5.5 0 1 0-5.5-3z';
  return (
    <g transform={`translate(${x} ${y}) scale(${size})`}>
      <path d={d} fill="#1B0F33" style={cast(0.4)} />
      <path d={d} fill={color} />
    </g>
  );
}

const together = (
  <>
    <Person x={14.5} y={20} size={0.82} color={ROSE} />
    <Person x={37.5} y={20} size={0.82} color={ROSE} />
    <Person x={26} y={24} size={1} color={CREAM} />
  </>
);

const UPRIGHTS = 'M17.5 10.5H23V40.5H17.5zM30.5 10.5H36V40.5H30.5z';
const ACROSS = 'M10.5 18H43.5V23.5H10.5zM10.5 31H43.5V36.5H10.5z';
// Four strips, woven: the code that is shared.
const join = (
  <>
    <path d={UPRIGHTS + ACROSS} fill="#24123F" style={cast(0.35, 2.2)} />
    <path d={UPRIGHTS} fill={CREAM} />
    <path d="M30.5 23.5H36V24.7H30.5zM17.5 36.5H23V37.7H17.5z" fill="#C9B08A" />
    <path d={ACROSS} fill={ROSE} />
    <path d="M17.5 17.2H23V24.4H17.5zM30.5 30.2H36V37.4H30.5z" fill={CREAM} />
    <path d="M16.3 18H17.5V23.5H16.3zM29.3 31H30.5V36.5H29.3z" fill="#D9708C" />
  </>
);

// One ribbon folded into an eight.
const infinite = (
  <>
    <g fill="none" strokeWidth="7" strokeLinejoin="round">
      <path d="M34 18L18 34H12.5L9.5 31V21L12.5 18H18L34 34H39.5L42.5 31V21L39.5 18z" stroke="#06332B" style={cast(0.4, 1.8)} />
      <path d="M34 18L18 34H12.5L9.5 31V21L12.5 18H18" stroke="#8FE0B0" />
      <path d="M18 18L34 34H39.5L42.5 31V21L39.5 18H34" stroke={CREAM} />
      <path d="M34 18L30 22" stroke="#8FE0B0" />
    </g>
    <path d="M13.1 18.1L18 14.5V21.5H15.6z" fill="#5FB88A" />
    <path d="M34 14.5L38.9 18.1L36.4 21.5H34z" fill="#D9C79C" />
  </>
);

const cell = (x: number, y: number) => `M${x + 2.5} ${y}h7a2.5 2.5 0 0 1 2.5 2.5v7a2.5 2.5 0 0 1-2.5 2.5h-7a2.5 2.5 0 0 1-2.5-2.5v-7a2.5 2.5 0 0 1 2.5-2.5z`;
const LETTERS = cell(23.5, 15) + cell(10, 28.5) + cell(23.5, 28.5);
// A pencil over the cells it fills.
const compose = (
  <>
    <path d={cell(10, 15) + LETTERS} fill="#7A3E00" style={cast(0.3, 1.5)} />
    <path d={cell(10, 15)} fill="#17543F" />
    <path d={LETTERS} fill="#FFFDF6" />
    <path d="M20 41L21.8 32.9L37.3 17.3L43.7 23.7L28.1 39.2z" fill="#5A2A00" style={cast(0.35)} />
    <g transform="translate(20 41) rotate(-45)">
      <path d="M0 0L7-4.5V4.5z" fill="#FFE3C0" />
      <path d="M0 0L2.6-1.7V1.7z" fill="#14402F" />
      <path d="M7-4.5H25V0H7z" fill="#EA5C84" />
      <path d="M7 0H25V4.5H7z" fill="#B62955" />
      <path d="M25-4.5H30V4.5H25z" fill={VIOLET} />
    </g>
  </>
);

const MODES = {
  together: { tile: VIOLET, drawing: together },
  join: { tile: VIOLET, drawing: join },
  infinite: { tile: '#1F6F52', drawing: infinite },
  compose: { tile: '#FFC233', drawing: compose },
} satisfies Record<string, { tile: string; drawing: ReactNode }>;

export interface PaperModeIconProps {
  readonly mode: keyof typeof MODES;
  readonly className?: string;
}

/** The picture of a way to play, on its own tile; its name stands beside it. */
export function PaperModeIcon({ mode, className }: PaperModeIconProps) {
  const { tile, drawing } = MODES[mode];
  return (
    <svg className={className} viewBox="0 0 52 52" overflow="visible" aria-hidden="true">
      <PaperSheet d={TILE} fill={tile} height={0.6} />
      {drawing}
    </svg>
  );
}
