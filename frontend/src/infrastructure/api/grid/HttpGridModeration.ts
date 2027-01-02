import { AuthoredPuzzleError, type GridModeration } from '@/application';
import { createGridApiClient } from './client';

const refusal = (status: number) => new AuthoredPuzzleError(status === 404 ? 'gone' : 'failed', `grid moderation request failed: HTTP ${status}`);

async function everyPage<T>(page: (cursor?: string) => Promise<{ readonly data?: { readonly items: T[]; readonly nextCursor: string | null }; readonly response: Response }>): Promise<T[]> {
  const all: T[] = [];
  let cursor: string | undefined;
  do {
    const { data, response } = await page(cursor);
    if (!data) throw refusal(response.status);
    all.push(...data.items);
    cursor = data.nextCursor ?? undefined;
  } while (cursor);
  return all;
}

/** HTTP adapter for `GridModeration` (ADR-0132 §4). */
export function createHttpGridModeration({ baseUrl }: { readonly baseUrl: string }): GridModeration {
  const client = createGridApiClient({ baseUrl });
  const of = (puzzleId: string) => ({ credentials: 'include', params: { path: { puzzleId } } }) as const;
  const done = async (call: Promise<{ readonly response: Response }>) => {
    const { response } = await call;
    if (!response.ok) throw refusal(response.status);
  };
  return {
    reported: () => everyPage((cursor) => client.GET('/v1/moderation/puzzles', { credentials: 'include', params: { query: { cursor } } })),
    removed: () => everyPage((cursor) => client.GET('/v1/moderation/removed-puzzles', { credentials: 'include', params: { query: { cursor } } })),
    async read(id) {
      const { data, response } = await client.GET('/v1/moderation/puzzles/{puzzleId}', of(id));
      if (!data) throw refusal(response.status);
      return data;
    },
    dismiss: (id) => done(client.DELETE('/v1/moderation/puzzles/{puzzleId}/reports', of(id))),
    remove: (id) => done(client.DELETE('/v1/moderation/puzzles/{puzzleId}', of(id))),
    restore: (id) => done(client.POST('/v1/moderation/puzzles/{puzzleId}/restore', of(id))),
    erase: (id) => done(client.DELETE('/v1/moderation/puzzles/{puzzleId}/text', of(id))),
  };
}
