import type { Puzzle } from '@/domain';
import type { GridSolution } from './DailySolutions';
import type { FilledCellInput } from './PuzzleSolver';

export interface CustomPuzzleSettings {
  readonly width: number;
  readonly height: number;
  readonly confirmWords: boolean;
}

export interface CustomPuzzleSummary extends CustomPuzzleSettings {
  readonly id: string;
  readonly totalLetterCells: number;
  readonly createdAt: string;
}

export type CustomPuzzleErrorKind = 'subscription-required' | 'signed-out' | 'already-generating' | 'busy' | 'failed';

export class CustomPuzzleError extends Error {
  readonly kind: CustomPuzzleErrorKind;
  constructor(kind: CustomPuzzleErrorKind, message: string) {
    super(message);
    this.kind = kind;
    this.name = 'CustomPuzzleError';
  }
}

/** Grids a subscriber starts alone at the size they choose (ADR-0128); they are read back through `PuzzleRepository.fetchById`. */
export interface CustomPuzzles {
  /** Rejects with a `CustomPuzzleError`. */
  create(settings: CustomPuzzleSettings): Promise<Puzzle>;
  /** Newest first. */
  list(): Promise<ReadonlyArray<CustomPuzzleSummary>>;
  /** Whether a complete word is right; served only on the caller's grids that confirm words. */
  checkWord(puzzleId: string, cells: ReadonlyArray<FilledCellInput>): Promise<boolean>;
  /** Null when the grid is not the caller's; rejects with a `CustomPuzzleError` when nobody is signed in. */
  fetchSolution(puzzleId: string): Promise<GridSolution | null>;
}
