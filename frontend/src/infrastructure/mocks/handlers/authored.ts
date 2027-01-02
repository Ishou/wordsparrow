import { delay, http, HttpResponse } from 'msw';
import type { components } from '@/infrastructure/api/grid/types';
import fixture from '../fixtures/authored.json';

type Puzzle = components['schemas']['Puzzle'];
type Summary = components['schemas']['AuthoredPuzzleSummary'];
type Entry = components['schemas']['AuthorEntryInput'];

// The preview always answers with the one grid of its fixture, whatever the words.
const CAMILLES = ['La fêtée', 'Corne au front', 'Il crache du feu', 'Avec 8 bougies', 'Sport du mercredi', 'Chien de Léa'];
const letterCells = fixture.cells.filter(({ kind }) => kind === 'letter').length;
export const AUTHORED_EXAMPLE = '0190e3a4-7a2c-7c9e-8f13-000000000001';
const REMOVED = '0190e3a4-7a2c-7c9e-8f13-00000000dead';
const YESTERDAY = new Date(Date.now() - 86_400_000).toISOString();

// The ids of the clues are new in each answer, as the service makes them.
const grid = (id: string): Puzzle => {
  const cells = fixture.cells.map((cell) => (cell.kind === 'definition' ? { ...cell, clueId: crypto.randomUUID() } : cell));
  const authorClueIds = cells.flatMap((cell) => ('clueId' in cell && CAMILLES.includes(cell.text!) ? [cell.clueId] : []));
  return {
    id, title: 'Grille', language: 'fr', width: fixture.width, height: fixture.height, hintsAllowed: 0, hintsRemaining: 0, secondsUntilNextHint: null, secondsUntilNextVerify: null,
    cells, createdAt: YESTERDAY, authored: { authorName: 'Camille', authorClueIds, name: mine.get(id)?.name },
  } as unknown as Puzzle;
};

const mine = new Map<string, Summary>([[AUTHORED_EXAMPLE, { id: AUTHORED_EXAMPLE, width: 10, height: 10, totalLetterCells: letterCells, entries: [['Léa', 'La fêtée'], ['Licorne', 'Corne au front'], ['Dragon', 'Il crache du feu'], ['Gâteau', 'Avec 8 bougies'], ['Médor', 'Chien de Léa'], ['Judo', 'Sport du mercredi']].map(([word, clue]) => ({ word: word!, clue: clue! })), createdAt: YESTERDAY }]]);
const removed = new Set([REMOVED]);
const problem = (status: number, slug: string, more: object = {}) => HttpResponse.json({ type: `https://bliss.example/errors/${slug}`, title: slug, status, ...more }, { status, headers: { 'content-type': 'application/problem+json' } });

export const authoredHandlers = [
  http.post('*/v1/puzzles/authored', async ({ request }) => {
    const { entries } = (await request.json()) as { entries: Entry[] };
    await delay(1500);
    const letters = entries.reduce((sum, { word }) => sum + word.length, 0);
    if (letters > 85) return problem(422, 'authored-words-do-not-fit', { leftOutEntryIndexes: [entries.length - 1] });
    const id = crypto.randomUUID();
    mine.set(id, { id, width: fixture.width, height: fixture.height, totalLetterCells: letterCells, entries, createdAt: new Date().toISOString() });
    return HttpResponse.json(grid(id), { status: 201 });
  }),
  http.get('*/v1/puzzles/authored', () => HttpResponse.json({ items: [...mine.values()].reverse(), nextCursor: null })),
  http.put('*/v1/puzzles/authored/:puzzleId/name', async ({ params, request }) => {
    const grid = mine.get(String(params.puzzleId));
    if (!grid) return problem(404, 'puzzle-not-found');
    const name = ((await request.json()) as { name: string }).name.trim() || undefined;
    mine.set(grid.id, { ...grid, name });
    return HttpResponse.json({ name });
  }),
  http.delete('*/v1/puzzles/authored/:puzzleId', ({ params }) => {
    mine.delete(String(params.puzzleId));
    removed.add(String(params.puzzleId));
    return new HttpResponse(null, { status: 204 });
  }),
  http.get('*/v1/puzzles/:puzzleId', ({ params }) => {
    const id = String(params.puzzleId);
    if (removed.has(id)) return problem(410, 'puzzle-removed');
    return mine.has(id) ? HttpResponse.json(grid(id)) : undefined;
  }),
  http.post('*/v1/puzzles/:puzzleId/report', () => new HttpResponse(null, { status: 204 })),
  http.post('*/v1/puzzles/:puzzleId/validate', async ({ params, request }) => {
    if (!mine.has(String(params.puzzleId))) return undefined;
    const { filledCells = [] } = (await request.clone().json()) as components['schemas']['ValidatePuzzleRequest'];
    const expected = new Map(fixture.cells.flatMap((c) => (c.kind === 'letter' ? [[`${c.position.row},${c.position.column}`, c.letter] as const] : [])));
    return HttpResponse.json({ solved: filledCells.length === letterCells && filledCells.every((c) => expected.get(`${c.row},${c.column}`) === c.letter) });
  }),
];
