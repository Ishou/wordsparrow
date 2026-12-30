import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import type { CustomPuzzles } from '@/application';
import { createHttpCustomPuzzles, createHttpPuzzleRepository } from '@/infrastructure';
import { handlers } from '@/infrastructure/mocks/handlers';

const baseUrl = 'http://localhost';
const server = setupServer(...handlers);
let custom: CustomPuzzles;
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  // The client keeps the fetch it finds when created, so it must come after the mock server.
  custom = createHttpCustomPuzzles({ baseUrl });
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const SETTINGS = { width: 10, height: 10, confirmWords: true };
const WRONG_WORD = [
  { row: 0, column: 1, letter: '?' },
  { row: 0, column: 2, letter: '?' },
];

describe('HttpCustomPuzzles', () => {
  it('creates a grid that reads back with its setting and shows up first in the list', async () => {
    await custom.create(SETTINGS);
    const created = await custom.create({ ...SETTINGS, confirmWords: false });

    expect(created.custom).toEqual({ confirmWords: false });
    expect((await createHttpPuzzleRepository({ baseUrl }).fetchById(created.id)).custom).toEqual({ confirmWords: false });
    expect((await custom.list())[0]).toMatchObject({ id: created.id, confirmWords: false });
  });

  it('gives a verdict on a word, and rejects when the grid does not confirm words', async () => {
    const confirmed = await custom.create(SETTINGS);
    const silent = await custom.create({ ...SETTINGS, confirmWords: false });

    expect(await custom.checkWord(confirmed.id, WRONG_WORD)).toBe(false);
    await expect(custom.checkWord(silent.id, WRONG_WORD)).rejects.toThrow('404');
  });

  it('gives the whole solution of a grid of the player, and none of another', async () => {
    const mine = await custom.create(SETTINGS);
    const solution = await custom.fetchSolution(mine.id);

    expect(solution?.puzzleId).toBe(mine.id);
    expect(solution?.cells).toHaveLength(mine.cells.filter((cell) => cell.kind === 'letter').length);
    expect(await custom.fetchSolution('0190e3a4-7a2c-7c9e-8f13-00000000dead')).toBeNull();
  });

  it('does not take any other 404 for the grid of someone else', async () => {
    server.use(http.get(`${baseUrl}/v1/puzzles/custom/:puzzleId/solution`, () => HttpResponse.json({}, { status: 404 })));
    await expect(custom.fetchSolution('0190e3a4-7a2c-7c9e-8f13-000000000001')).rejects.toMatchObject({ kind: 'failed' });
  });

  it('says that nobody is signed in when the solution is refused', async () => {
    server.use(http.get(`${baseUrl}/v1/puzzles/custom/:puzzleId/solution`, () => HttpResponse.json({}, { status: 401 })));
    await expect(custom.fetchSolution('0190e3a4-7a2c-7c9e-8f13-000000000001')).rejects.toMatchObject({ kind: 'signed-out' });
  });

  it.each([
    [401, 'signed-out'],
    [403, 'subscription-required'],
    [429, 'already-generating'],
    [422, 'failed'],
    [500, 'failed'],
    [503, 'failed'],
    [503, 'busy', 'https://bliss.example/errors/generation-busy'],
  ])('tells a %i apart as %s', async (status, kind, type = 'about:blank') => {
    server.use(http.post('*/v1/puzzles/custom', () => HttpResponse.json({ type, title: 'x', status }, { status })));
    await expect(custom.create(SETTINGS)).rejects.toMatchObject({ kind });
  });
});
