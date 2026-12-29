import type { ArrowDirection, DefinitionClue } from '@/domain';

// Fixed board geometry shared by the solo + co-op grids: the grid never reflows — PanZoom scales/pans it.
const CELL = 56;
const GAP = 2;
const EDGE = 1.5;

export interface BoardGeometry {
  readonly cell: number;
  readonly gap: number;
  /** From one cell to the next. */
  readonly stride: number;
  /** Of a letter cell, at its foot and on its right. */
  readonly edge: number;
  /** Pixels of the screen in one px. */
  readonly dpr: number;
}

/** The browser rounds each cell to the pixels of the screen: any fraction left here makes some gaps wider than others. */
export function boardGeometry(dpr: number): BoardGeometry {
  const whole = (px: number) => Math.max(1, Math.round(px * dpr));
  return { cell: whole(CELL) / dpr, gap: whole(GAP) / dpr, stride: (whole(CELL) + whole(GAP)) / dpr, edge: Math.max(1, Math.ceil(EDGE * dpr - 0.5)) / dpr, dpr };
}

// Per-letter stagger of the home mini-game's glow.
export const SOLVE_STAGGER_MS = 45;

export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

// A definition clue exits rightward (across) rather than downward — drives the stacked-def-cell sort.
export const exitsRight = (a: ArrowDirection): boolean => a === 'right' || a === 'right-down';

/** The clues of a cell from top to bottom, as it is drawn. */
export const stacked = (clues: readonly DefinitionClue[]): readonly DefinitionClue[] => [...clues].sort((x, y) => Number(!exitsRight(x.arrow)) - Number(!exitsRight(y.arrow)));
