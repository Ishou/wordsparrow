import { AuthoredPuzzleError, type AuthoredPuzzleErrorKind, type AuthoredPuzzles, type AuthoredPuzzleSummary } from '@/application';
import { createGridApiClient, type GridApiClient } from './client';
import { apiPuzzleToDomain } from './mapper';

const KIND_BY_STATUS: Readonly<Record<number, AuthoredPuzzleErrorKind>> = {
  400: 'refused',
  401: 'signed-out',
  403: 'subscription-required',
  404: 'gone',
  410: 'gone',
  422: 'do-not-fit',
  502: 'lost',
  504: 'lost',
  522: 'lost',
  524: 'lost',
};

// Two answers share the 429, and a 503 can also come from in front of the server.
const KIND_BY_TYPE: Readonly<Record<string, AuthoredPuzzleErrorKind>> = {
  'authored-daily-quota-reached': 'enough-for-today',
  'generation-in-progress': 'already-generating',
  'generation-busy': 'busy',
  'invalid-puzzle-id': 'gone',
};

interface Refusal {
  readonly type?: string;
  readonly leftOutEntryIndexes?: readonly number[];
  readonly errors?: ReadonlyArray<{ readonly entryIndex?: number }>;
}

function refusal(status: number, problem: Refusal | undefined): AuthoredPuzzleError {
  const kind = KIND_BY_TYPE[problem?.type?.split('/').pop() ?? ''] ?? KIND_BY_STATUS[status] ?? 'failed';
  return new AuthoredPuzzleError(kind, `authored puzzle request failed: HTTP ${status}`, problem?.leftOutEntryIndexes ?? problem?.errors?.flatMap(({ entryIndex }) => entryIndex ?? []));
}

/** HTTP adapter for `AuthoredPuzzles` (ADR-0132). */
export function createHttpAuthoredPuzzles(
  options: { readonly baseUrl: string } | { readonly client: GridApiClient },
): AuthoredPuzzles {
  const client = 'client' in options ? options.client : createGridApiClient({ baseUrl: options.baseUrl });
  const page = async (cursor?: string) => {
    const { data, error, response } = await client.GET('/v1/puzzles/authored', { credentials: 'include', params: { query: { cursor } } });
    if (error || !data) throw refusal(response.status, error);
    return data;
  };
  return {
    latest: async () => (await page()).items,
    async create(entries) {
      const { data, error, response } = await client.POST('/v1/puzzles/authored', {
        credentials: 'include',
        body: { entries: entries.map(({ word, clue }) => ({ word: word.trim(), clue: clue.trim() })) },
      });
      if (error || !data) throw refusal(response.status, error as Refusal);
      return apiPuzzleToDomain(data);
    },
    async list() {
      const grids: AuthoredPuzzleSummary[] = [];
      let cursor: string | undefined;
      do {
        const { items, nextCursor } = await page(cursor);
        grids.push(...items);
        cursor = nextCursor ?? undefined;
      } while (cursor);
      return grids;
    },
    async rename(puzzleId, name) {
      const { data, error, response } = await client.PUT('/v1/puzzles/authored/{puzzleId}/name', { credentials: 'include', params: { path: { puzzleId } }, body: { name } });
      if (error || !data) throw refusal(response.status, error);
      return data.name;
    },
    async remove(puzzleId) {
      const { error, response } = await client.DELETE('/v1/puzzles/authored/{puzzleId}', { credentials: 'include', params: { path: { puzzleId } } });
      if (!response.ok) throw refusal(response.status, error);
    },
    async open(puzzleId) {
      const { data, error, response } = await client.GET('/v1/puzzles/{puzzleId}', { credentials: 'include', params: { path: { puzzleId } } });
      if (error || !data) throw refusal(response.status, error as Refusal);
      if (!data.authored) throw new AuthoredPuzzleError('gone', 'not a grid made by a player');
      return apiPuzzleToDomain(data);
    },
    async report(puzzleId, reason) {
      const { error, response } = await client.POST('/v1/puzzles/{puzzleId}/report', { params: { path: { puzzleId } }, body: { reason } });
      if (!response.ok) throw refusal(response.status, error);
    },
  };
}
