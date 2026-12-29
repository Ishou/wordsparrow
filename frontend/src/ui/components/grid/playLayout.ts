import type { ArrowDirection, DefinitionClue } from '@/domain';

// Fixed board geometry shared by the solo + co-op grids: the grid never reflows — PanZoom scales/pans it.
export const CELL = 56;
export const GAP = 2.5;
export const STRIDE = CELL + GAP;

// Per-letter stagger of the home mini-game's glow.
export const SOLVE_STAGGER_MS = 45;

export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

// A definition clue exits rightward (across) rather than downward — drives the stacked-def-cell sort.
export const exitsRight = (a: ArrowDirection): boolean => a === 'right' || a === 'right-down';

/** The clues of a cell from top to bottom, as it is drawn. */
export const stacked = (clues: readonly DefinitionClue[]): readonly DefinitionClue[] => [...clues].sort((x, y) => Number(!exitsRight(x.arrow)) - Number(!exitsRight(y.arrow)));
