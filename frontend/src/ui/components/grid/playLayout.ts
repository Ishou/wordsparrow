import type { ArrowDirection } from '@/domain';

// Fixed board geometry shared by the solo + co-op grids: the grid never reflows — PanZoom scales/pans it.
export const CELL = 56;
export const GAP = 2.5;
export const STRIDE = CELL + GAP;

// Linear per-letter stagger for the home mini-game glow; the play-grid ripple + sound pulse
// now share the accelerando cadence in application/grid/solvePulse.ts.
export const SOLVE_STAGGER_MS = 45;

export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

// A definition clue exits rightward (across) rather than downward — drives the stacked-def-cell sort.
export const exitsRight = (a: ArrowDirection): boolean => a === 'right' || a === 'right-down';
