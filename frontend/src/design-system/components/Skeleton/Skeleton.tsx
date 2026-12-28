import { css, cx } from 'styled-system/css';
import type { CSSProperties } from 'react';

// Tone matches the surface the placeholder sits on.
export type SkeletonTone = 'jade' | 'deep' | 'onCard';

export interface SkeletonProps {
  readonly width?: number | string;
  readonly height?: number | string;
  readonly radius?: number | string;
  readonly circle?: boolean;
  readonly tone?: SkeletonTone;
  readonly className?: string;
  readonly style?: CSSProperties;
}

// CSS-var form (not a token string): inline React style can't resolve Panda tokens, but custom properties re-resolve under [data-theme=dark].
const TONE_BG: Record<SkeletonTone, string> = {
  jade: 'var(--colors-ws-skeleton-jade)',
  deep: 'var(--colors-ws-skeleton-deep)',
  onCard: 'var(--colors-ws-skeleton-on-card)',
};

// Five breaths, eight seconds: past that the page says that nothing came.
export const breathes = css({ animation: 'wsBreathe token(durations.fete) ease-in-out 5', _motionReduce: { animation: 'none' } });
const base = cx(breathes, css({ borderRadius: '8px' }));

function toLen(v: number | string | undefined): string | undefined {
  return typeof v === 'number' ? `${v}px` : v;
}

export function Skeleton({ width, height, radius, circle, tone = 'jade', className, style }: SkeletonProps) {
  return (
    <span
      aria-hidden="true"
      className={cx(base, className)}
      style={{
        display: 'block',
        width: toLen(width),
        height: toLen(height),
        borderRadius: circle ? '50%' : toLen(radius),
        background: TONE_BG[tone],
        ...style,
      }}
    />
  );
}
