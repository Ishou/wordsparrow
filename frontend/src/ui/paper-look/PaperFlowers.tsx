import { BLOSSOM, castAt, SHADOWS } from '@/design-system';

const FOLD = 'M0 0C1.5-1.4 4.2-3.7 4.2-7C4.2-9.7 2.9-11.2 1.3-11.2L0-9.6z';
const BUD = 'M0 4C-5.4 2-4.6-7 0-12.5C4.6-7 5.4 2 0 4z';
const CUP = 'M-4.2 1C-4 7 4 7 4.2 1L0 3.6z';
const WOOD_EDGE = 'var(--colors-ws-scene-bark-edge)';

/** The shapes the flowers below are made of, once per drawing. */
export function PaperFlowerDefs({ prefix }: { readonly prefix: string }) {
  return (
    <defs>
      <path id={`${prefix}petals`} d={BLOSSOM.outline} />
      <path id={`${prefix}folds`} d={BLOSSOM.folds} />
      <g id={`${prefix}heart`}>
        <path d={BLOSSOM.heart} fill="#FFC233" />
        <path d={BLOSSOM.stamens} stroke="#8E1D45" strokeWidth="0.8" strokeLinecap="round" />
      </g>
      <g id={`${prefix}bud`}>
        <path d={BUD} fill="#EA5C84" />
        <path d="M0 4C5.4 2 4.6-7 0-12.5z" fill="#D93F6C" />
        <path d={CUP} style={{ fill: WOOD_EDGE }} />
      </g>
      <g id={`${prefix}swollen`}>
        <path d={BUD} fill="#EA5C84" />
        <path d="M0-12.5C2.5-9.8 3.9-7 4.1-3.4L0.6-6.6L-1.6-3L-4.1-3.8C-3.9-7-2.5-9.8 0-12.5z" style={{ fill: 'var(--paper-petal)' }} />
        <path d="M0 4C5.4 2 4.6-7 0-12.5L0.6-6.6z" fill="#D93F6C" opacity="0.55" />
        <path d={CUP} style={{ fill: WOOD_EDGE }} />
      </g>
      <g id={`${prefix}half`}>
        <path d={BLOSSOM.petal} transform="translate(0 4) scale(0.95 1.5)" style={{ fill: 'var(--paper-rose-fold)' }} />
        <path d={BLOSSOM.petal} transform="translate(0 4) rotate(-27) scale(0.85 1.3)" style={{ fill: 'var(--paper-petal)' }} />
        <path d={BLOSSOM.petal} transform="translate(0 4) rotate(27) scale(0.85 1.3)" style={{ fill: 'var(--paper-petal-fold)' }} />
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
      <g style={SHADOWS}><g style={castAt(0.35)}><path d={BLOSSOM.petal} transform={transform} /></g></g>
      <path d={BLOSSOM.petal} transform={transform} fill="#FFC4D0" />
      <path d={FOLD} transform={transform} fill="#F7A6B9" />
    </>
  );
}
