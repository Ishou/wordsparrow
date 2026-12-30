import type { RevealedWordCell } from './PuzzleSolver';

export interface GridSolution {
  /** The grid these letters belong to: a daily can have been replaced since it was opened. */
  readonly puzzleId: string;
  readonly cells: ReadonlyArray<RevealedWordCell>;
}

export interface DailySolutions {
  /** Resolves to null as long as the server's day is not over (ADR-0135); other failures reject. */
  fetchSolution(date: string): Promise<GridSolution | null>;
}
