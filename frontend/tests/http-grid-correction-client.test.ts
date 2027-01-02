import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import { ClueWithoutOneWord, LastClueForbidden } from '@/application/correction';
import { createGridCorrectionClient } from '@/infrastructure';

const BASE = 'http://grid.test';
const client = createGridCorrectionClient({ baseUrl: BASE });

const server = setupServer();

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('GridCorrectionClient.reverseCorrection', () => {
  it('POSTs oldClueText + wordText and returns the reversed kind', async () => {
    let captured: Record<string, unknown> = {};
    server.use(
      http.post(`${BASE}/v1/corrections/reverse`, async ({ request }) => {
        captured = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ reversedKind: 'forbid_clue' });
      }),
    );

    await expect(client.reverseCorrection('Animal qui miaule', { wordText: 'CHAT' })).resolves.toBe('forbid_clue');
    expect(captured).toEqual({ oldClueText: 'Animal qui miaule', wordText: 'CHAT' });
  });

  it('sends the grid when the word is not known, and tolerates a null reversedKind', async () => {
    let captured: Record<string, unknown> = {};
    server.use(
      http.post(`${BASE}/v1/corrections/reverse`, async ({ request }) => {
        captured = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ reversedKind: null });
      }),
    );

    await expect(client.reverseCorrection('Animal qui miaule', { puzzleId: 'p1' })).resolves.toBeNull();
    expect(captured).toEqual({ oldClueText: 'Animal qui miaule', puzzleId: 'p1' });
  });

  it('throws when the response carries no body', async () => {
    server.use(
      http.post(`${BASE}/v1/corrections/reverse`, () => new HttpResponse(null, { status: 500 })),
    );

    await expect(client.reverseCorrection('Animal qui miaule', { wordText: 'CHAT' })).rejects.toThrow(/reverseCorrection failed: 500/);
  });
});

describe('a clue the server cannot tie to one word', () => {
  const problem = (status: number, name: string) => () => HttpResponse.json({ type: `https://bliss.example/errors/${name}`, title: 'x', status }, { status, headers: { 'Content-Type': 'application/problem+json' } });

  it.each([
    [404, 'clue-not-on-puzzle', 'absent'],
    [409, 'clue-on-several-words', 'several'],
    [409, 'clue-already-corrected', 'corrected'],
  ])('says why: %i %s', async (status, name, reason) => {
    server.use(http.get(`${BASE}/v1/corrections/preview`, problem(status, name)), http.post(`${BASE}/v1/corrections`, problem(status, name)));
    await expect(client.previewCorrection('Note', { puzzleId: 'p1' })).rejects.toEqual(new ClueWithoutOneWord(reason as 'absent'));
    await expect(client.submitCorrection({ kind: 'replace', oldClueText: 'Note', newClueText: 'Son', puzzleId: 'p1' })).rejects.toMatchObject({ reason });
  });

  it('keeps its own answer for the only clue of a word', async () => {
    server.use(http.post(`${BASE}/v1/corrections`, problem(409, 'last-clue-forbidden')));
    await expect(client.submitCorrection({ kind: 'forbid_clue', oldClueText: 'Note', wordText: 'DO' })).rejects.toBeInstanceOf(LastClueForbidden);
  });
});
