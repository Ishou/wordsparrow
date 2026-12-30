import type { GridSolution, DailySolutions } from '@/application';
import { createGridApiClient } from './client';

export function createHttpDailySolutions(options: { readonly baseUrl: string; readonly fetch?: typeof globalThis.fetch }): DailySolutions {
  const client = createGridApiClient(options);
  return {
    async fetchSolution(date): Promise<GridSolution | null> {
      const { data, error, response } = await client.GET('/v1/puzzles/daily/solution', { params: { query: { date } } });
      if (error && 'type' in error && error.type?.endsWith('/solution-not-available')) return null;
      if (error || !data) throw new Error(`daily solution fetch failed: HTTP ${response.status}`);
      return { puzzleId: data.puzzleId, cells: data.cells };
    },
  };
}
