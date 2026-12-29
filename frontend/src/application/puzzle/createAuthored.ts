import type { AuthoredEntry, Puzzle } from '@/domain';
import { AuthoredPuzzleError, type AuthoredPuzzles } from './AuthoredPuzzles';

const same = (a: readonly AuthoredEntry[], b: readonly AuthoredEntry[]) => a.length === b.length && a.every(({ word, clue }, i) => word.trim() === b[i]?.word.trim() && clue.trim() === b[i]?.clue.trim());

/** Asks for the grid; after a lost connection or an unexplained failure, looks for it before anyone asks for a second one. */
export async function createAuthored(puzzles: AuthoredPuzzles, entries: readonly AuthoredEntry[]): Promise<Pick<Puzzle, 'id' | 'width' | 'height'>> {
  const earlier = await puzzles.list().catch(() => undefined);
  const known = new Set((earlier ?? []).map(({ id }) => id));
  try {
    return await puzzles.create(entries);
  } catch (error) {
    if (error instanceof AuthoredPuzzleError && error.kind !== 'failed') throw error;
    // Without the earlier grids, one with the same words could be any of them.
    const made = earlier && (await puzzles.list().catch(() => [])).find((grid) => !known.has(grid.id) && same(grid.entries, entries));
    if (made) return made;
    throw new AuthoredPuzzleError('failed', 'no answer while the grid was being made');
  }
}
