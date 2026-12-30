import { describe, expect, it, vi } from 'vitest';
import { createHttpDailySolutions } from '@/infrastructure';

const answering = (status: number, body: unknown) => {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': status < 400 ? 'application/json' : 'application/problem+json' } }));
  return { fetch, solutions: createHttpDailySolutions({ baseUrl: 'https://api.example.test', fetch: fetch as unknown as typeof globalThis.fetch }) };
};

describe('HttpDailySolutions', () => {
  it('asks for the letters of a day and says which grid they belong to', async () => {
    const cells = [{ row: 0, column: 1, letter: 'O' }];
    const { fetch, solutions } = answering(200, { puzzleId: 'grid-1', date: '2026-05-04', cells });

    await expect(solutions.fetchSolution('2026-05-04')).resolves.toEqual({ puzzleId: 'grid-1', cells });
    expect(fetch.mock.calls[0]![0].url).toBe('https://api.example.test/v1/puzzles/daily/solution?date=2026-05-04');
  });

  it('resolves to null as long as the server refuses that day', async () => {
    await expect(answering(404, { type: 'https://bliss.example/errors/solution-not-available', title: 'Solution indisponible', status: 404 }).solutions.fetchSolution('2026-05-04')).resolves.toBeNull();
  });

  it.each([
    [500, { title: 'Erreur', status: 500 }],
    [404, { type: 'about:blank', title: 'Not Found', status: 404 }],
    [404, {}],
  ])('rejects on any other failure (%s)', async (status, body) => {
    await expect(answering(status, body).solutions.fetchSolution('2026-05-04')).rejects.toThrow(String(status));
  });
});
