// Kept separate from the Grid component so the board logic is unit-testable.

import type { AnswerDirection } from '../Cell/AnswerArrow';

export type GridCellSpec =
  | { readonly kind: 'empty' }
  // `active` = part of the focused word (blush); `cursor` = the single focused cell (sakura).
  | { readonly kind: 'letter'; readonly letter: string; readonly active?: boolean; readonly cursor?: boolean }
  | { readonly kind: 'def'; readonly clues: readonly string[]; readonly arrow?: AnswerDirection; readonly active?: boolean };

export interface GridLayout {
  readonly columns: number;
  readonly cells: readonly GridCellSpec[];
}

export interface ResolvedCell {
  readonly spec: GridCellSpec;
  readonly row: number;
  readonly col: number;
}

// Reject ragged layouts up front so the renderer can trust columns × rows.
export function resolveGrid(layout: GridLayout): readonly ResolvedCell[] {
  if (layout.columns < 1) throw new Error('Grid layout needs at least one column');
  if (layout.cells.length % layout.columns !== 0) {
    throw new Error(`Grid cells (${layout.cells.length}) is not a multiple of columns (${layout.columns})`);
  }
  return layout.cells.map((spec, i) => ({
    spec,
    row: Math.floor(i / layout.columns),
    col: i % layout.columns,
  }));
}

/** Arrows drawn in each cell, by cell index: a clue points into the cell on its right or below it. */
export function arrowsInCells({ columns, cells }: GridLayout): ReadonlyMap<number, readonly AnswerDirection[]> {
  const arrows = new Map<number, readonly AnswerDirection[]>();
  cells.forEach((spec, i) => {
    if (spec.kind !== 'def') return;
    const direction = spec.arrow ?? 'right';
    const first = direction.startsWith('right') ? i + 1 : i + columns;
    arrows.set(first, [...(arrows.get(first) ?? []), direction]);
  });
  return arrows;
}

export function rowCount(layout: GridLayout): number {
  if (layout.columns < 1) throw new Error('Grid layout needs at least one column');
  if (layout.cells.length % layout.columns !== 0) {
    throw new Error(`Grid cells (${layout.cells.length}) is not a multiple of columns (${layout.columns})`);
  }
  return layout.cells.length / layout.columns;
}
