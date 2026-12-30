import { CustomPuzzleError, type CustomPuzzleErrorKind, type CustomPuzzles } from '@/application';
import { createGridApiClient, type GridApiClient } from './client';
import { apiPuzzleToDomain } from './mapper';

const KIND_BY_STATUS: Readonly<Record<number, CustomPuzzleErrorKind>> = {
  401: 'signed-out',
  403: 'subscription-required',
  429: 'already-generating',
};

/** HTTP adapter for `CustomPuzzles`; every call reads the session cookie. */
export function createHttpCustomPuzzles(
  options: { readonly baseUrl: string } | { readonly client: GridApiClient },
): CustomPuzzles {
  const client = 'client' in options ? options.client : createGridApiClient({ baseUrl: options.baseUrl });

  return {
    async create(settings) {
      const { data, error, response } = await client.POST('/v1/puzzles/custom', {
        credentials: 'include',
        body: { width: settings.width, height: settings.height, confirmWords: settings.confirmWords },
      });
      if (error || !data) {
        const { type } = (error ?? {}) as { readonly type?: string };
        // A 503 can also come from in front of the server.
        const busy = type?.endsWith('/generation-busy');
        throw new CustomPuzzleError(busy ? 'busy' : KIND_BY_STATUS[response.status] ?? 'failed', `custom puzzle create failed: HTTP ${response.status}`);
      }
      return apiPuzzleToDomain(data);
    },

    async list() {
      const { data, error, response } = await client.GET('/v1/puzzles/custom', { credentials: 'include' });
      if (error || !data) throw new Error(`custom puzzle list failed: HTTP ${response.status}`);
      return data.items;
    },

    async checkWord(puzzleId, cells) {
      const { data, error, response } = await client.POST('/v1/puzzles/{puzzleId}/check-word', {
        params: { path: { puzzleId } },
        credentials: 'include',
        body: { cells: [...cells] },
      });
      if (error || !data) throw new Error(`word check failed: HTTP ${response.status}`);
      return data.correct;
    },

    async fetchSolution(puzzleId) {
      const { data, error, response } = await client.GET('/v1/puzzles/custom/{puzzleId}/solution', { params: { path: { puzzleId } }, credentials: 'include' });
      if (error && 'type' in error && error.type?.endsWith('/puzzle-not-found')) return null;
      if (error || !data) throw new CustomPuzzleError(KIND_BY_STATUS[response.status] ?? 'failed', `custom puzzle solution fetch failed: HTTP ${response.status}`);
      return { puzzleId: data.puzzleId, cells: data.cells };
    },
  };
}
