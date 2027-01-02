import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { GridModeration } from '@/application';
import { createHttpGridModeration } from '@/infrastructure';
import { moderationHandlers, REMOVED_EXAMPLE, REPORTED_EXAMPLE } from '@/infrastructure/mocks/handlers/moderation';

const BASE = 'http://grid.test';
let moderation: GridModeration;
const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  moderation = createHttpGridModeration({ baseUrl: BASE });
});
beforeEach(() => server.resetHandlers(...moderationHandlers()));
afterAll(() => server.close());

const ids = (grids: ReadonlyArray<{ readonly id: string }>) => grids.map(({ id }) => id);

describe('the grids of players, for the maintainer', () => {
  it('lists what is reported and what is removed, with the name when there is one', async () => {
    expect(await moderation.reported()).toMatchObject([{ id: REPORTED_EXAMPLE, name: 'Les perles du bureau', authorName: 'Dominique', reports: [{ reason: 'private_person', count: 2 }, { reason: 'insult', count: 1 }] }]);
    const [removed] = await moderation.removed();
    expect(removed).toMatchObject({ id: REMOVED_EXAMPLE, authorName: 'Camille', keptUntil: expect.any(String) });
    expect(removed).not.toHaveProperty('name');
  });

  it.each(['reported', 'removed'] as const)('reads every page of what is %s', async (kind) => {
    const page = ({ request }: { request: Request }) => HttpResponse.json(request.url.includes('cursor=next') ? { items: [{ id: 'b' }], nextCursor: null } : { items: [{ id: 'a' }], nextCursor: 'next' });
    server.use(http.get(`${BASE}/v1/moderation/puzzles`, page), http.get(`${BASE}/v1/moderation/removed-puzzles`, page));
    expect(ids(await moderation[kind]())).toEqual(['a', 'b']);
  });

  it('removes a grid, which stays readable, and puts it back without its reports', async () => {
    await moderation.remove(REPORTED_EXAMPLE);
    expect(ids(await moderation.reported())).toEqual([]);
    expect(ids(await moderation.removed())).toContain(REPORTED_EXAMPLE);
    expect((await moderation.read(REPORTED_EXAMPLE)).keptUntil).toBeDefined();

    await moderation.restore(REPORTED_EXAMPLE);
    expect(await moderation.read(REPORTED_EXAMPLE)).toMatchObject({ entries: expect.arrayContaining([{ word: 'Retard', clue: 'Sa spécialité' }]) });
    expect(ids(await moderation.removed())).not.toContain(REPORTED_EXAMPLE);
    expect(ids(await moderation.reported())).toEqual([]);
  });

  it('dismisses the reports and keeps the grid', async () => {
    await moderation.dismiss(REPORTED_EXAMPLE);
    expect(ids(await moderation.reported())).toEqual([]);
    expect((await moderation.read(REPORTED_EXAMPLE)).keptUntil).toBeUndefined();
  });

  it('erases for good: nothing is left to read or put back', async () => {
    await moderation.erase(REMOVED_EXAMPLE);
    await expect(moderation.read(REMOVED_EXAMPLE)).rejects.toMatchObject({ kind: 'gone' });
    await expect(moderation.restore(REMOVED_EXAMPLE)).rejects.toMatchObject({ kind: 'gone' });
  });

  it('tells a refusal from a grid that is gone', async () => {
    server.use(http.all(`${BASE}/v1/moderation/*`, () => new HttpResponse(null, { status: 403 })));
    await expect(moderation.reported()).rejects.toMatchObject({ kind: 'failed' });
    await expect(moderation.remove(REPORTED_EXAMPLE)).rejects.toMatchObject({ kind: 'failed' });
  });
});
