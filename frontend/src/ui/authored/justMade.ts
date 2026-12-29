import type { AuthoredEntry, Puzzle } from '@/domain';

export interface MadeGrid {
  readonly puzzle: Puzzle;
  readonly entries: readonly AuthoredEntry[];
}

let made: MadeGrid | undefined;

/** Hands a grid just made to its own page, which then has nothing to load. */
export function handOver(grid: MadeGrid): void {
  made = grid;
}

/** Given once: any later visit asks the server, which knows whether the grid is still there. */
export function takeOver(puzzleId: string): MadeGrid | undefined {
  const taken = made?.puzzle.id === puzzleId ? made : undefined;
  made = undefined;
  return taken;
}
