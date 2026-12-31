import type { GridSolution, PaperGrids } from '@/application';
import { apiPuzzleToDomain } from './mapper';
import type { components } from './types';

interface PaperFile {
  readonly number: number;
  readonly dailyId: string;
  readonly puzzle: components['schemas']['Puzzle'];
  readonly letters: GridSolution['cells'];
}

/** Reads the files shipped with the site, one per sheet (ADR-0136). */
export function createStaticPaperGrids(fetch: typeof globalThis.fetch = (...args) => globalThis.fetch(...args)): PaperGrids {
  return {
    async open(number) {
      const response = await fetch(`/grilles-papier/${number}.json`);
      // The development server answers a missing file with the page of the site.
      if (response.status === 404 || (response.ok && !response.headers.get('content-type')?.includes('json'))) return null;
      if (!response.ok) throw new Error(`paper grid fetch failed: HTTP ${response.status}`);
      const { puzzle, letters, dailyId } = await response.json() as PaperFile;
      return { puzzle: { ...apiPuzzleToDomain(puzzle), paper: { number } }, solution: { puzzleId: puzzle.id, cells: letters }, dailyId };
    },
  };
}
