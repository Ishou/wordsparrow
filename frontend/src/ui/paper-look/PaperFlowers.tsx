import { castAt, SHADOWS } from '@/design-system';

const PETALS = 'M0 0C-4.6-2-7-5.6-5.4-8.8C-4.2-10.9-1.6-10.8 0-9.3C1.6-10.8 4.2-10.9 5.4-8.8C7-5.6 4.6-2 0 0zM0 0C0.5-5 3.2-8.4 6.7-7.9C9.1-7.4 9.8-4.9 8.8-2.9C10.8-1.8 11.7 0.6 10 2.4C7.5 4.9 3.3 3.8 0 0zM0 0C4.9-1.1 9 0.4 9.5 3.9C9.8 6.3 7.6 7.8 5.5 7.5C5.1 9.7 3 11.3 0.8 10.3C-2.4 8.6-2.5 4.3 0 0zM0 0C2.5 4.3 2.4 8.6-0.8 10.3C-3 11.3-5.1 9.7-5.5 7.5C-7.6 7.8-9.8 6.3-9.5 3.9C-9 0.4-4.9-1.1 0 0zM0 0C-3.3 3.8-7.5 4.9-10 2.4C-11.7 0.6-10.8-1.8-8.8-2.9C-9.8-4.9-9.1-7.4-6.7-7.9C-3.2-8.4-0.5-5 0 0z';
const FOLDS = 'M0 0C4.6-2 7-5.6 5.4-8.8C4.2-10.9 1.6-10.8 0-9.3zM0 0C3.3 3.8 7.5 4.9 10 2.4C11.7 0.6 10.8-1.8 8.8-2.9zM0 0C-2.5 4.3-2.4 8.6 0.8 10.3C3 11.3 5.1 9.7 5.5 7.5zM0 0C-4.9-1.1-9 0.4-9.5 3.9C-9.8 6.3-7.6 7.8-5.5 7.5zM0 0C-0.5-5-3.2-8.4-6.7-7.9C-9.1-7.4-9.8-4.9-8.8-2.9z';
const HEART = 'M-0.6-3L2.4-1.9Q3.3-1.6 3-0.6L1.9 2.4Q1.6 3.3 0.6 3L-2.4 1.9Q-3.3 1.6-3 0.6L-1.9-2.4Q-1.6-3.3-0.6-3z';
const PETAL = 'M0 0C-4.6-2-7-5.6-5.4-8.8C-4.2-10.9-1.6-10.8 0-9.3C1.6-10.8 4.2-10.9 5.4-8.8C7-5.6 4.6-2 0 0z';
const FOLD = 'M0 0C4.6-2 7-5.6 5.4-8.8C4.2-10.9 1.6-10.8 0-9.3z';
const BUD = 'M0 4C-6 1-5-8 0-12C5-8 6 1 0 4z';
const CUP = 'M-5 0C-5 7 5 7 5 0L0 3.4z';
const WOOD_EDGE = 'var(--colors-ws-scene-bark-edge)';

/** The shapes the flowers below are made of, once per drawing. */
export function PaperFlowerDefs({ prefix }: { readonly prefix: string }) {
  return (
    <defs>
      <path id={`${prefix}petals`} d={PETALS} />
      <path id={`${prefix}folds`} d={FOLDS} />
      <g id={`${prefix}heart`}>
        <path d={HEART} fill="#FFC233" />
        <path d="M0-3.4V-5.4M3.2-1.1L5.1-1.7M2 2.8L3.2 4.4M-2 2.8L-3.2 4.4M-3.2-1.1L-5.1-1.7" stroke="#8E1D45" strokeWidth="0.8" strokeLinecap="round" />
      </g>
      <g id={`${prefix}bud`}>
        <path d={BUD} fill="#EA5C84" />
        <path d="M0 4C6 1 5-8 0-12z" fill="#D93F6C" />
        <path d={CUP} style={{ fill: WOOD_EDGE }} />
      </g>
      <g id={`${prefix}swollen`}>
        <path d={BUD} fill="#EA5C84" />
        <path d="M0-12C2.8-9.8 4.2-7 4.1-3.4L0.6-6.6L-1.6-3L-4.1-3.8C-4.2-7-2.8-9.8 0-12z" style={{ fill: 'var(--paper-petal)' }} />
        <path d="M0 4C6 1 5-8 0-12L0.6-6.6z" fill="#D93F6C" opacity="0.55" />
        <path d={CUP} style={{ fill: WOOD_EDGE }} />
      </g>
      <g id={`${prefix}half`}>
        <path d={PETAL} transform="translate(0 4) scale(0.95 1.5)" style={{ fill: 'var(--paper-rose-fold)' }} />
        <path d={PETAL} transform="translate(0 4) rotate(-27) scale(0.85 1.3)" style={{ fill: 'var(--paper-petal)' }} />
        <path d={PETAL} transform="translate(0 4) rotate(27) scale(0.85 1.3)" style={{ fill: 'var(--paper-petal-fold)' }} />
        <path d={CUP} style={{ fill: WOOD_EDGE }} />
      </g>
    </defs>
  );
}

export interface PaperFlowerProps {
  readonly prefix: string;
  readonly x: number;
  readonly y: number;
  /** Half its width. */
  readonly r: number;
  readonly angle?: number;
}

const place = (x: number, y: number, angle: number, r: number) => `translate(${x} ${y}) rotate(${angle}) scale(${r / 10})`;

/** An open cherry flower, whole, on its own centre. */
export function PaperBlossom({ prefix, x, y, r, angle = 0, tone = 'rose' }: PaperFlowerProps & { readonly tone?: 'rose' | 'petal' }) {
  const transform = place(x, y, angle, r);
  const petals = <use href={`#${prefix}petals`} transform={transform} />;
  return (
    <>
      <g style={SHADOWS}><g style={castAt(0.5)}>{petals}</g></g>
      <g style={{ fill: `var(--paper-${tone})` }}>{petals}</g>
      <use href={`#${prefix}folds`} transform={transform} style={{ fill: `var(--paper-${tone}-fold)` }} />
      <use href={`#${prefix}heart`} transform={transform} />
    </>
  );
}

/** A flower before it opens, on the end of its stem: closed, swollen, or half open. */
export function PaperBud({ prefix, x, y, r, angle = 0, stage = 'bud' }: PaperFlowerProps & { readonly stage?: 'bud' | 'swollen' | 'half' }) {
  return <use href={`#${prefix}${stage}`} transform={place(x, y, angle, r)} />;
}

/** A petal come down, on an edge or in the air. */
export function PaperPetal({ x, y, r, angle = 0 }: Omit<PaperFlowerProps, 'prefix'>) {
  const transform = place(x, y, angle, r);
  return (
    <>
      <g style={SHADOWS}><g style={castAt(0.35)}><path d={PETAL} transform={transform} /></g></g>
      <path d={PETAL} transform={transform} fill="#FFC4D0" />
      <path d={FOLD} transform={transform} fill="#F7A6B9" />
    </>
  );
}
