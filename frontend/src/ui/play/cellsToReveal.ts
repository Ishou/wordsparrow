import type { GridSolution } from '@/application';
import type { Position } from '@/domain';

/** The letters to write: those of the word that are missing or wrong, or only the one in hand, else the first of them. */
export function cellsToReveal(part: 'letter' | 'word', { cells }: GridSolution, word: ReadonlyArray<Position>, inHand: Position | undefined, letterAt: (row: number, col: number) => string): GridSolution['cells'] {
  const open = word.flatMap(({ row, col }) => cells.filter((c) => c.row === row && c.column === col && letterAt(row, col) !== c.letter));
  if (part === 'word') return open;
  return [open.find((c) => c.row === inHand?.row && c.column === inHand.col) ?? open[0]].filter((c) => c !== undefined);
}
