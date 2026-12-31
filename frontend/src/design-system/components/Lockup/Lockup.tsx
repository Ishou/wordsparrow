import type { CSSProperties } from 'react';
import { css } from 'styled-system/css';
import { SparrowShapes } from './SparrowShapes';

// WordSparrow brand lockup: the sparrow and the bichrome wordmark.

export interface SparrowMarkProps {
  readonly size?: number;
  readonly tone?: WordmarkTone;
}

export function SparrowMark({ size = 64, tone = 'jade' }: SparrowMarkProps) {
  return (
    <svg width={size} height={size} viewBox="-27.5 -28 52 52" style={{ flex: 'none' }} aria-hidden="true">
      <SparrowShapes tail={TONE[tone].word} />
    </svg>
  );
}

export type WordmarkTone = 'jade' | 'dark' | 'sky';
const TONE: Record<WordmarkTone, { word: string; sparrow: string; weight: number }> = {
  jade: { word: 'var(--colors-ws-jade-ink)', sparrow: 'var(--colors-ws-nav-accent)', weight: 500 },
  dark: { word: '#FBF6E9', sparrow: '#F3A9C2', weight: 500 },
  sky: { word: 'var(--colors-ws-sky-text)', sparrow: 'var(--colors-ws-sky-accent)', weight: 600 },
};
// With the text twice as large on a narrow phone, « Sparrow » goes under « Word ».
const wordmark = css({ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'baseline', fontFamily: 'wsDisplay', lineHeight: '1', letterSpacing: '-0.015em', whiteSpace: 'nowrap' });

export interface WordmarkProps {
  readonly size?: number;
  readonly tone?: WordmarkTone;
}

export function Wordmark({ size = 46, tone = 'jade' }: WordmarkProps) {
  const t = TONE[tone];
  return (
    <span className={wordmark} style={{ fontSize: size }}>
      <span style={{ color: t.word, fontWeight: t.weight }}>Word</span>
      <span style={{ color: t.sparrow, fontWeight: 600 }}>Sparrow</span>
    </span>
  );
}

export interface LockupProps {
  readonly orientation?: 'horizontal' | 'vertical';
  readonly tone?: WordmarkTone;
  readonly iconSize?: number;
  readonly textSize?: number;
  readonly gap?: number;
}

export function Lockup({ orientation = 'horizontal', tone = 'jade', iconSize = 64, textSize = 46, gap = 18 }: LockupProps) {
  const wrap: CSSProperties = {
    display: 'inline-flex',
    flexDirection: orientation === 'vertical' ? 'column' : 'row',
    alignItems: 'center',
    gap,
  };
  return (
    <span style={wrap} role="img" aria-label="WordSparrow">
      <SparrowMark size={iconSize} tone={tone} />
      <Wordmark size={textSize} tone={tone} />
    </span>
  );
}
