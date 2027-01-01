import type { ReactNode } from 'react';
import type { Moves } from './sceneMoves';

/** A part of a little scene, resting where its move ends; or as it stands in the calm picture. */
export function Moving({ name, moves, calm, children }: { readonly name: string; readonly moves: Moves; readonly calm: boolean; readonly children: ReactNode }) {
  const { frames, calm: still } = moves[name]!;
  const { transform, opacity } = calm ? still : frames.at(-1)!;
  return <g data-move={name} style={{ transform, opacity }}>{children}</g>;
}
