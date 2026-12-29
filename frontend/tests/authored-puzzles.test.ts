import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { AuthoredPuzzleError, createAuthored, type AuthoredPuzzles } from '@/application';
import { createHttpAuthoredPuzzles } from '@/infrastructure';
import made from '@/infrastructure/mocks/fixtures/authored.json';

const URL = 'http://grid.test/v1/puzzles/authored';
const server = setupServer();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  puzzles = createHttpAuthoredPuzzles({ baseUrl: 'http://grid.test' });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

let puzzles: AuthoredPuzzles;
const entries = [{ word: ' Léa', clue: 'La fêtée ' }, { word: 'Dragon', clue: 'Il crache du feu' }, { word: 'Judo', clue: 'Le mercredi' }];
const item = (id: string, of = entries) => ({ id, width: 10, height: 10, totalLetterCells: 70, entries: of.map(({ word, clue }) => ({ word: word.trim(), clue: clue.trim() })), createdAt: '2026-12-01T10:00:00Z' });
const problem = (status: number, body: object = {}) => HttpResponse.json({ type: 'about:blank', title: 'x', status, ...body }, { status });

describe('asking for a player-made grid', () => {
  it('sends the words trimmed and gives back the grid with its author', async () => {
    let sent: unknown;
    server.use(http.post(URL, async ({ request }) => { sent = await request.json(); return HttpResponse.json({ ...made, authored: { authorName: 'Camille' } }, { status: 201 }); }));
    const puzzle = await puzzles.create(entries);
    expect(sent).toEqual({ entries: [{ word: 'Léa', clue: 'La fêtée' }, entries[1], entries[2]] });
    expect(puzzle.authored).toEqual({ authorName: 'Camille' });
  });

  it.each([
    [401, '', 'signed-out'], [403, '', 'subscription-required'], [500, '', 'failed'], [503, '', 'failed'], [503, 'https://x/generation-busy', 'busy'],
    [429, 'https://x/generation-in-progress', 'already-generating'], [429, 'https://x/authored-daily-quota-reached', 'enough-for-today'],
  ])('tells a %i %s apart', async (status, type, kind) => {
    server.use(http.post(URL, () => problem(status, { type })));
    await expect(puzzles.create(entries)).rejects.toMatchObject({ kind });
  });

  it('says which words did not fit', async () => {
    server.use(http.post(URL, () => problem(422, { leftOutEntryIndexes: [2] })));
    await expect(puzzles.create(entries)).rejects.toMatchObject({ kind: 'do-not-fit', entryIndexes: [2] });
  });

  it('says which entry the server refused', async () => {
    server.use(http.post(URL, () => problem(400, { errors: [{ reason: 'clue_has_unsupported_character', entryIndex: 1 }] })));
    await expect(puzzles.create(entries)).rejects.toMatchObject({ kind: 'refused', entryIndexes: [1] });
  });

  it('reads the grids of every page', async () => {
    server.use(http.get(URL, ({ request }) => HttpResponse.json(request.url.includes('cursor=next') ? { items: [item('b')], nextCursor: null } : { items: [item('a')], nextCursor: 'next' })));
    expect((await puzzles.list()).map(({ id }) => id)).toEqual(['a', 'b']);
  });

  it.each([[400, 'invalid-puzzle-id'], [404, 'puzzle-not-found'], [410, 'puzzle-removed']])('a %i %s is a grid that is gone', async (status, type) => {
    server.use(http.get('http://grid.test/v1/puzzles/:id', () => problem(status, { type: `https://x/${type}` })));
    await expect(puzzles.open('0190e3a4-7a2c-7c9e-8f13-00000000dead')).rejects.toMatchObject({ kind: 'gone' });
  });

  it('never opens a grid that no player made', async () => {
    server.use(http.get('http://grid.test/v1/puzzles/:id', () => HttpResponse.json({ ...made, authored: undefined })));
    await expect(puzzles.open('0190e3a4-7a2c-7c9e-8f13-000000000002')).rejects.toMatchObject({ kind: 'gone' });
  });
});

describe('an error without a body', () => {
  it.each([401, 500, 502])('a %i is not taken for a grid erased or reported', async (status) => {
    const empty = () => new HttpResponse(null, { status });
    server.use(http.delete(`${URL}/:id`, empty), http.post('http://grid.test/v1/puzzles/:id/report', empty));
    await expect(puzzles.remove('0190e3a4-7a2c-7c9e-8f13-00000000dead')).rejects.toBeInstanceOf(AuthoredPuzzleError);
    await expect(puzzles.report('0190e3a4-7a2c-7c9e-8f13-00000000dead', 'insult')).rejects.toBeInstanceOf(AuthoredPuzzleError);
  });
});

describe('a connection lost while the grid is made', () => {
  const lists = (...answers: ReturnType<typeof item>[][]) => http.get(URL, () => HttpResponse.json({ items: answers.length > 1 ? answers.shift() : answers[0], nextCursor: null }));

  it('finds the grid that was made all the same', async () => {
    server.use(http.post(URL, () => HttpResponse.error()), lists([item('old')], [item('new'), item('old')]));
    await expect(createAuthored(puzzles, entries)).resolves.toMatchObject({ id: 'new' });
  });

  it('finds it too when something in front of the server gave up', async () => {
    server.use(http.post(URL, () => new HttpResponse('<html></html>', { status: 504 })), lists([], [item('new')]));
    await expect(createAuthored(puzzles, entries)).resolves.toMatchObject({ id: 'new' });
  });

  it('does not take an earlier grid with the same words for it', async () => {
    server.use(http.post(URL, () => HttpResponse.error()), lists([item('old')]));
    await expect(createAuthored(puzzles, entries)).rejects.toMatchObject({ kind: 'failed' });
  });

  it('does not guess when the earlier grids are unknown', async () => {
    let asked = 0;
    server.use(http.post(URL, () => HttpResponse.error()), http.get(URL, () => (asked++ === 0 ? HttpResponse.error() : HttpResponse.json({ items: [item('old')], nextCursor: null }))));
    await expect(createAuthored(puzzles, entries)).rejects.toMatchObject({ kind: 'failed' });
  });

  it('does not look for a grid the server refused', async () => {
    let asked = 0;
    server.use(http.post(URL, () => problem(403)), http.get(URL, () => { asked += 1; return HttpResponse.json({ items: [], nextCursor: null }); }));
    await expect(createAuthored(puzzles, entries)).rejects.toBeInstanceOf(AuthoredPuzzleError);
    expect(asked).toBe(1);
  });
});
