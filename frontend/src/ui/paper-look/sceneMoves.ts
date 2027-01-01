import type { Frame } from '@/ui/lib/motion';

export interface Move {
  readonly frames: ReadonlyArray<Frame>;
  /** How it stands in the calm picture. */
  readonly calm: Frame;
}
export type Moves = Readonly<Record<string, Move>>;
export interface Box { readonly x: number; readonly y: number; readonly width: number; readonly height: number }

export const at = (x: number, y: number, more = '') => `translate(${round(x)}px, ${round(y)}px)${more}`;
export const round = (n: number) => Math.round(n * 10) / 10;
