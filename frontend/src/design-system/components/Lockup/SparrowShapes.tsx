import { useId, type CSSProperties } from 'react';
import { awayFromLight, SHADOWS } from '../../look/paperLight';

interface Pose {
  readonly turn: number;
  readonly tail: number;
  readonly wing?: number;
  /** Raised on the far side, when both show. */
  readonly farWing?: number;
  readonly beak?: number;
  readonly eye?: 'open' | 'wide' | 'happy' | 'asleep';
  readonly look?: readonly [number, number];
  readonly legs?: 'standing' | 'sitting' | 'flying';
  readonly puffed?: boolean;
  readonly letter?: boolean;
}

const SITTING = { turn: 6, tail: 16, wing: -8, legs: 'sitting', puffed: true } as const;
const POSES = {
  perched: { turn: -8, tail: -4 },
  searching: { turn: 24, tail: -26, wing: 6, eye: 'wide', look: [2.4, 2] },
  singing: { turn: -16, tail: -10, wing: 64, farWing: 108, beak: 26, eye: 'happy' },
  carrying: { turn: -10, tail: 8, wing: 88, farWing: 124, look: [2, 2], legs: 'flying', letter: true },
  puffed: { turn: 0, tail: 4, wing: -6, eye: 'happy', puffed: true },
  sleeping: { ...SITTING, eye: 'asleep' },
  peeking: { ...SITTING, look: [2.4, 0] },
  glancing: { ...SITTING, look: [-2.4, 1] },
} as const satisfies Record<string, Pose>;

export type SparrowPose = keyof typeof POSES;

export interface SparrowShapesProps {
  /** Any CSS colour. Follow the text beside the bird: a dark tail vanishes at night. */
  readonly tail: string;
  /** Standing somewhere, with its feet and its feathers, too fine for the logo. */
  readonly perched?: boolean;
  readonly pose?: SparrowPose;
  /** Looks to the left; the light keeps its side, which a mirrored parent would turn. */
  readonly mirrored?: boolean;
}

const BODY = 'M-40-50H40Q50-50 50-40V14L14 50H-40Q-50 50-50 40V-40Q-50-50-40-50z';
const ROUND_BODY = 'M-34-50H34Q52-50 52-30V14L14 52H-34Q-54 52-54 30V-30Q-52-50-34-50z';
const WING = 'M12-18L17 12L-3 40L-50 31L-22 6z';
const CORNER = 'M50 14L14 50L11 14Q11 10 15 10z';
const LETTER = 'M-17 1H25V31H-17z';
const FEET = { standing: 'M-14 46V72M-26 73H-4M16 44V72M5 73H29', flying: 'M-20 44L-38 60M-2 48L-20 66' };
const EYELID = '#4A0F28';
// Its feet stay on the same line in every pose that has some; in flight it is a little higher.
const DROP = { standing: 0, sitting: 23.5, flying: -17 };

function Wing({ turn, far, feathers }: { readonly turn: number; readonly far?: boolean; readonly feathers?: string }) {
  return (
    <g transform={`translate(${far ? 24 : 2} ${far ? -14 : 0}) rotate(${turn} 6 -8)`}>
      <path d={WING} style={{ fill: 'var(--paper-cast)', opacity: 0.32, ...awayFromLight(5, 6) }} />
      <path d={WING} fill="#D78798" />
      <g style={awayFromLight(1.6, 1.8)}>
        <path d={WING} fill={far ? '#8E1D45' : '#B62955'} />
        {feathers ? <path d={WING} fill={`url(#${feathers})`} /> : null}
        <path d="M12-18L17 12L-3 40z" fill={far ? '#741537' : '#971D47'} />
      </g>
    </g>
  );
}

function Eye({ kind, look: [x, y] }: { readonly kind: NonNullable<Pose['eye']>; readonly look: readonly [number, number] }) {
  if (kind === 'happy') return <path d="M12-17Q24-32 36-17" fill="none" stroke={EYELID} strokeWidth="5.6" strokeLinecap="round" />;
  if (kind === 'asleep') return <path d="M12-22Q24-9 36-22M16-14L13-8M24-12V-6M32-14L35-8" fill="none" stroke={EYELID} strokeWidth="4" strokeLinecap="round" />;
  return (
    <>
      <circle cx="24" cy="-22" r={kind === 'wide' ? 16 : 14} fill="#FFF" />
      <circle cx={24 + x * 1.6} cy={-22 + y * 1.6} r="8.4" fill="#10261E" />
      <circle cx={27 + x * 1.6} cy={-25.4 + y * 1.6} r="2.8" fill="#FFF" />
    </>
  );
}

/** The sparrow, a grid cell folded in paper, around its own centre, its feet at 16 under it. The one drawing behind the logo and the mascot. */
export function SparrowShapes({ tail, perched = false, pose = 'perched', mirrored = false }: SparrowShapesProps) {
  const feathersId = `f${useId().replace(/\W/g, '')}`;
  const { turn, tail: tailTurn, wing = 0, farWing, beak = 0, eye = 'open', look = [2, 1], legs = 'standing', puffed, letter }: Pose = POSES[pose];
  const body = puffed ? ROUND_BODY : BODY;
  const feet = perched && legs !== 'sitting' ? <path d={FEET[legs]} fill="none" stroke="#E8931A" strokeWidth="6.5" strokeLinecap="round" /> : null;
  const wide = puffed ? 0.3 : 0.25;
  return (
    <g transform={`translate(0 ${-3 + DROP[legs] / 4}) scale(${mirrored ? -wide : wide} ${puffed ? 0.2625 : 0.25})`} style={mirrored ? { '--paper-mirror': -1 } as CSSProperties : undefined}>
      {perched ? (
        <pattern id={feathersId} width="15" height="15" patternUnits="userSpaceOnUse" patternTransform="rotate(28)">
          <path d="M0 0L3.8 3V10.5L0 7.5zM7.5 0L3.8 3V10.5L7.5 7.5zM7.5 7.5L11.3 10.5V18L7.5 15zM15 7.5L11.3 10.5V18L15 15zM7.5-7.5L11.3-4.5V3L7.5 0zM15-7.5L11.3-4.5V3L15 0z" fill="#E77A98" opacity="0.6" />
        </pattern>
      ) : null}
      {legs === 'standing' ? feet : null}
      <g transform={`rotate(${turn})`}>
        {legs === 'flying' ? feet : null}
        {farWing === undefined ? null : <Wing far turn={farWing} />}
        <g transform={`rotate(${tailTurn} -44 6)`}>
          <path d="M-42-14L-98-30L-88-8L-104 8L-42 26z" style={{ fill: tail }} />
          <path d="M-42 6L-88-8L-104 8L-42 26z" style={{ fill: 'var(--paper-tail-fold)' }} />
        </g>
        <path d="M46-10L80-6L46 6z" fill="#E8931A" transform={`rotate(${beak * 0.75} 46 -8)`} />
        <g transform={`rotate(${beak * -0.35} 46 -10)`}><path d="M46-30L86-9L46-6z" fill="#FFC233" /><path d="M46-30L86-9L46-20z" fill="#FFDD85" /></g>
        {letter ? (
          <g transform="translate(78 -4) rotate(8)">
            <path d={LETTER} style={{ fill: 'var(--paper-cast)', opacity: 0.3, ...awayFromLight(4, 5) }} />
            <path d={LETTER} fill="#FFFDF6" />
            <path d="M-17 1L4 18L25 1" fill="#FFE3B4" stroke="#E7B565" strokeWidth="2" />
            <path d="M4 11L10 17L4 23L-2 17z" fill="#D93F6C" />
          </g>
        ) : null}
        <path d={body} style={{ ...SHADOWS, ...awayFromLight(7, 7) }} />
        <path d={body} fill="#FFB3C4" />
        <g style={awayFromLight(2, 2)}><path d={body} fill="#D93F6C" /><path d="M-46-46Q-43-50-38-50H38Q50-50 50-38V14L36 28z" fill="#EA5C84" /></g>
        <path d="M50 14L14 50L8 6Q9 2 14 3z" style={{ fill: 'var(--paper-cast)', opacity: 0.3, ...awayFromLight(5, 3) }} />
        <path d={CORNER} fill="#FFD0D8" />
        <path d="M50 14L14 50L30 30z" fill="#FFEDEA" />
        <path d="M37-7.4L45.4 1L37 9.4L28.6 1z" fill="#8E1D45" />
        <Eye kind={eye} look={look} />
        <Wing turn={wing} feathers={perched ? feathersId : undefined} />
      </g>
    </g>
  );
}
