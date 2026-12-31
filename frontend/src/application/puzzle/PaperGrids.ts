import type { Puzzle } from '@/domain';
import type { GridSolution } from './DailySolutions';
import type { PuzzleSolver } from './PuzzleSolver';

/** The grid of a printed sheet, with its letters (ADR-0136). */
export interface PaperGrid {
  readonly puzzle: Puzzle;
  readonly solution: GridSolution;
  /** The daily it was copied from, for a report on one of its clues. */
  readonly dailyId: string;
}

export interface PaperGrids {
  /** Null when no sheet has this number; other failures reject. */
  open(number: number): Promise<PaperGrid | null>;
}

const PAPER_NUMBER = /^[1-9]\d{0,3}$/;

/** The number on a sheet, or null for anything else an address can hold. */
export const readPaperNumber = (text: string): number | null => (PAPER_NUMBER.test(text) ? Number(text) : null);

/** Checks against the letters that came with the grid: the server does not know it. */
export function solverFrom({ cells }: GridSolution): PuzzleSolver {
  const letterAt = new Map(cells.map(({ row, column, letter }) => [`${row},${column}`, letter]));
  const isRight = ({ row, column, letter }: { readonly row: number; readonly column: number; readonly letter: string }) => letterAt.get(`${row},${column}`) === letter;
  return {
    validate: async (_id, filled) => ({ solved: filled.length === letterAt.size && filled.every(isRight) }),
    verify: async (_id, filled) => ({ cells: filled.map((cell) => ({ row: cell.row, column: cell.column, correct: isRight(cell) })), secondsUntilNextVerify: 0 }),
  };
}
