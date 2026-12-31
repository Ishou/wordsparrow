import type { components } from '../../src/infrastructure/api/grid/types.ts';

type Schemas = components['schemas'];
type Letter = { readonly row: number; readonly column: number; readonly letter: string };

/** A paper grid as the site serves it (ADR-0136). */
export interface PaperFile {
  readonly number: number;
  /** The daily it was copied from: a report on a clue leads to it. */
  readonly dailyId: string;
  readonly puzzle: Schemas['Puzzle'];
  readonly letters: ReadonlyArray<Letter>;
}

export const MOST_FILES = 30;

export const fileName = (number: number): string => `${number}.json`;

/** What is wrong with a file, or null. */
export function problemOf(file: PaperFile): string | null {
  const { number, dailyId, puzzle, letters } = file;
  if (!Number.isInteger(number) || number < 1 || number > 9999) return 'the number must be between 1 and 9999';
  if (puzzle.id === dailyId) return 'the grid still has the id of the daily';
  const cells = puzzle.cells.flatMap((cell) => (cell.kind === 'letter' ? [`${cell.position.row},${cell.position.column}`] : []));
  const given = new Set(letters.map(({ row, column }) => `${row},${column}`));
  if (cells.length === 0 || given.size !== letters.length || given.size !== cells.length || !cells.every((cell) => given.has(cell))) return 'the solution does not fill the grid';
  return letters.every(({ letter }) => /^[A-Z]$/.test(letter)) ? null : 'a letter of the solution is not from A to Z';
}

/** Copies a daily into a grid of its own: what belongs to a player or to a day stays behind. */
export function paperFile(number: number, daily: Schemas['Puzzle'], solution: Schemas['DailySolution'], id: string): PaperFile {
  if (daily.id !== solution.puzzleId) throw new Error('the grid and the solution are not of the same version: try again in a few minutes');
  const { title, language, width, height, cells, createdAt } = daily;
  const puzzle = { id, title, language, width, height, cells, createdAt, hintsAllowed: 0, hintsRemaining: 0 } as Schemas['Puzzle'];
  const file = { number, dailyId: daily.id, puzzle, letters: solution.cells.map(({ row, column, letter }) => ({ row, column, letter })) };
  const problem = problemOf(file);
  if (problem) throw new Error(problem);
  return file;
}
