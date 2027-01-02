import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthoredPuzzleError, type AuthoredPuzzles } from '@/application';
import { authoredCreation } from '@/application/puzzle/authoredCreation';
import { createHttpAuthoredPuzzles } from '@/infrastructure';
import { AUTHORED_EXAMPLE, authoredHandlers } from '@/infrastructure/mocks/handlers/authored';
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
    [401, '', 'signed-out'], [403, '', 'subscription-required'], [500, '', 'failed'], [503, '', 'failed'], [502, '', 'lost'], [504, '', 'lost'], [522, '', 'lost'], [524, '', 'lost'], [503, 'https://x/generation-busy', 'busy'],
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

  it('marks the words of its author at each reading, whatever the ids of its clues have become', async () => {
    const seen: string[] = [];
    server.use(...authoredHandlers);
    server.events.on('response:mocked', async ({ response }) => { seen.push(...((await response.clone().json()) as { authored: { authorClueIds: string[] } }).authored.authorClueIds); });
    const marked = async () => (await puzzles.open(AUTHORED_EXAMPLE)).cells.flatMap((cell) => (cell.kind === 'definition' ? cell.clues : [])).filter(({ byAuthor }) => byAuthor).map(({ text }) => text).sort();
    const first = await marked();
    expect(first).toEqual(['Avec 8 bougies', 'Chien de Léa', 'Corne au front', 'Il crache du feu', 'La fêtée', 'Sport du mercredi']);
    expect(await marked()).toEqual(first);
    await vi.waitFor(() => expect(new Set(seen).size).toBe(12));
    server.events.removeAllListeners();
  });

  it('never opens a grid that no player made', async () => {
    server.use(http.get('http://grid.test/v1/puzzles/:id', () => HttpResponse.json({ ...made, authored: undefined })));
    await expect(puzzles.open('0190e3a4-7a2c-7c9e-8f13-000000000002')).rejects.toMatchObject({ kind: 'gone' });
  });
});

describe('the name of a grid', () => {
  it('is the one the server keeps', async () => {
    let sent: unknown;
    server.use(http.put(`${URL}/:id/name`, async ({ request }) => { sent = await request.json(); return HttpResponse.json({ name: 'Pour Léa' }); }));
    await expect(puzzles.rename(AUTHORED_EXAMPLE, ' Pour  Léa')).resolves.toBe('Pour Léa');
    expect(sent).toEqual({ name: ' Pour  Léa' });
  });

  it('is gone when the server keeps none', async () => {
    server.use(http.put(`${URL}/:id/name`, () => HttpResponse.json({})));
    await expect(puzzles.rename(AUTHORED_EXAMPLE, ' ')).resolves.toBeUndefined();
  });

  it('comes with the grid and in the list', async () => {
    server.use(
      http.get(URL, () => HttpResponse.json({ items: [{ ...item('a'), name: 'Pour Léa' }], nextCursor: null })),
      http.get('http://grid.test/v1/puzzles/:id', () => HttpResponse.json({ ...made, authored: { authorName: 'Camille', name: 'Pour Léa' } })),
    );
    expect((await puzzles.open(AUTHORED_EXAMPLE)).authored).toEqual({ authorName: 'Camille', name: 'Pour Léa' });
    expect((await puzzles.list())[0]!.name).toBe('Pour Léa');
  });

  it.each([[404, 'gone'], [401, 'signed-out'], [500, 'failed']])('a %i says why it was not kept', async (status, kind) => {
    server.use(http.put(`${URL}/:id/name`, () => new HttpResponse(null, { status })));
    await expect(puzzles.rename(AUTHORED_EXAMPLE, 'Léa')).rejects.toMatchObject({ kind });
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
  type Answer = () => Response | Promise<Response>;
  const lost: Answer = () => HttpResponse.error();
  const list = (...ids: string[]): Answer => () => HttpResponse.json({ items: ids.map((id) => item(id)), nextCursor: 'more' });
  const inProgress: Answer = () => problem(429, { type: 'https://x/generation-in-progress' });
  const inOrder = (answers: Answer[]) => {
    const asked = vi.fn(() => (answers.length > 1 ? answers.shift()! : answers[0]!)());
    return asked;
  };
  const busy: Answer = () => problem(503, { type: 'https://x/generation-busy' });
  function creation(posts: Answer[], lists: Answer[], until = 60) {
    const sent = inOrder(posts);
    const read = inOrder(lists);
    server.use(http.post(URL, sent), http.get(URL, read));
    return { create: authoredCreation(puzzles, { every: 5, until }), sent, read };
  }

  it.each([['the connection', lost], ['something in front of the server', () => new HttpResponse('<html></html>', { status: 504 })]])('waits for the grid when %s gave up', async (_what, gaveUp) => {
    const { create, sent } = creation([gaveUp], [list('old'), list('old'), list('old'), list('new', 'old')]);
    await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
    expect(sent).toHaveBeenCalledOnce();
  });

  it('gives up in the end, and never takes an earlier grid with the same words for it', async () => {
    const { create, read } = creation([lost], [list('old')]);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    expect(read.mock.calls.length).toBeGreaterThan(3);
  });

  it('finds the first grid before asking for a second one', async () => {
    const { create, sent } = creation([lost], [list('old'), list('old'), list('new', 'old')], 0);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
    expect(sent).toHaveBeenCalledOnce();
  });

  it('goes on waiting when the grid whose answer was lost is still being made', async () => {
    const { create } = creation([lost, inProgress], [list('old'), list('old'), list('old'), list('old'), list('new', 'old')], 0);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    await expect(create(entries)).rejects.toMatchObject({ kind: 'already-generating' });
    await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
  });

  it('says at once that another grid is being made', async () => {
    const { create, read } = creation([inProgress], [list()]);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'already-generating' });
    expect(read).toHaveBeenCalledOnce();
  });

  it('never sends the same words again while the list cannot tell whether their grid is there', async () => {
    const { create, sent } = creation([lost], [list('old'), list('old'), lost, list('new', 'old')], 0);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    expect(sent).toHaveBeenCalledOnce();
    await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
    expect(sent).toHaveBeenCalledOnce();
  });

  describe('when the grids already made could not be read before sending', () => {
    const DAY = 86_400_000;
    const since = (...grids: [id: string, ago: number][]): Answer => () => HttpResponse.json({ items: grids.map(([id, ago]) => ({ ...item(id), createdAt: new Date(Date.now() - ago).toISOString() })), nextCursor: null });

    it('takes the grid of these words made since for the one that was asked for', async () => {
      const { create, sent } = creation([lost], [lost, lost, since(['new', 0], ['old', 2 * DAY])]);
      await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
      await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
      expect(sent).toHaveBeenCalledOnce();
    });

    it('never takes an older one, and waits for the one that was asked for', async () => {
      const { create } = creation([lost], [lost, since(['old', 2 * DAY]), since(['new', 0], ['old', 2 * DAY])]);
      await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
    });

    it('takes it as well when the clock of the device is two minutes ahead', async () => {
      const { create, sent } = creation([lost], [lost, lost, since(['new', 120_000])]);
      await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
      await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
      expect(sent).toHaveBeenCalledOnce();
    });

    it('gives up at once when nothing can be read at all', async () => {
      const { create, read } = creation([lost], [lost], 60_000);
      await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
      expect(read).toHaveBeenCalledTimes(2);
    });
  });

  it('sends other words at once, and still looks for the first grid before its words are sent again', async () => {
    const others = entries.map(({ word, clue }) => ({ word, clue: `${clue} ?` }));
    const { create, sent } = creation([lost, () => HttpResponse.json({ ...made, id: 'other' }, { status: 201 })], [list('old'), list('old'), list('new', 'old')], 0);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
    await expect(create(others)).resolves.toMatchObject({ id: 'other' });
    await expect(create(entries)).resolves.toMatchObject({ id: 'new' });
    expect(sent).toHaveBeenCalledTimes(2);
  });

  it('does not take a new grid of other words for it', async () => {
    const { create } = creation([lost], [list(), () => HttpResponse.json({ items: [item('other', entries.slice(1))], nextCursor: null })], 0);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'failed' });
  });

  it('does not look for a grid the server refused', async () => {
    const { create, read } = creation([busy], [list()]);
    await expect(create(entries)).rejects.toMatchObject({ kind: 'busy' });
    expect(read).toHaveBeenCalledOnce();
  });

  it('sends without waiting for the grids already made, and reads their newest page only', async () => {
    const { create, read } = creation([() => HttpResponse.json({ ...made, id: 'made' }, { status: 201 })], [() => new Promise(() => {})]);
    await expect(create(entries)).resolves.toMatchObject({ id: 'made' });
    expect(read.mock.calls.length).toBeLessThanOrEqual(1);
  });

  it('starts over once a grid is made', async () => {
    const { create } = creation([lost], [list(), list('first'), list('first'), list('second', 'first')]);
    await expect(create(entries)).resolves.toMatchObject({ id: 'first' });
    await expect(create(entries)).resolves.toMatchObject({ id: 'second' });
  });
});
