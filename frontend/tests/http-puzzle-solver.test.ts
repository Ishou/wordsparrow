import { describe, expect, it, vi } from 'vitest';
import { createHttpPuzzleSolver } from '@/infrastructure';
import { VerifyRequestError } from '@/application';

const json = (body: unknown, status = 200, type = 'application/json') =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': type },
  });

const PUZZLE_ID = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';

describe('HttpPuzzleSolver — validate', () => {
  it('POSTs filledCells against /v1/puzzles/{id}/validate and unwraps the binary verdict', async () => {
    const fetchSpy = vi.fn().mockResolvedValue(json({ solved: false }));
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: fetchSpy,
    });

    const result = await solver.validate(PUZZLE_ID, [
      { row: 0, column: 1, letter: 'P' },
      { row: 0, column: 3, letter: 'G' },
    ]);

    const call = fetchSpy.mock.calls[0][0];
    const url = call instanceof Request ? call.url : String(call);
    const init = call instanceof Request ? call : fetchSpy.mock.calls[0][1];
    expect(url).toBe(`https://api.example.test/v1/puzzles/${PUZZLE_ID}/validate`);
    expect((init as Request).method ?? init.method).toBe('POST');
    const body = await (init as Request).clone().text();
    expect(JSON.parse(body)).toEqual({
      filledCells: [
        { row: 0, column: 1, letter: 'P' },
        { row: 0, column: 3, letter: 'G' },
      ],
    });
    expect(result).toEqual({ solved: false });
  });

  it('rejects with the RFC 7807 detail on a 400 problem body', async () => {
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: vi.fn().mockResolvedValue(
        json(
          {
            type: 'https://bliss.example/errors/invalid-validate-request',
            title: 'Invalid request',
            status: 400,
            detail: 'duplicate (row, column)',
          },
          400,
          'application/problem+json',
        ),
      ),
    });
    await expect(
      solver.validate(PUZZLE_ID, [{ row: 0, column: 0, letter: 'A' }]),
    ).rejects.toThrow(/duplicate/);
  });
});

describe('HttpPuzzleSolver — verify', () => {
  it('POSTs the filled cells to /v1/puzzles/{id}/verify with credentials and unwraps the verdicts', async () => {
    const cells = [
      { row: 0, column: 1, correct: true },
      { row: 0, column: 3, correct: false },
    ];
    const fetchSpy = vi.fn().mockResolvedValue(
      json({ cells, secondsUntilNextVerify: 1800 }),
    );
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: fetchSpy,
    });

    const result = await solver.verify(PUZZLE_ID, [
      { row: 0, column: 1, letter: 'P' },
      { row: 0, column: 3, letter: 'G' },
    ]);

    const call = fetchSpy.mock.calls[0][0];
    const url = call instanceof Request ? call.url : String(call);
    const init = call instanceof Request ? call : fetchSpy.mock.calls[0][1];
    expect(url).toBe(`https://api.example.test/v1/puzzles/${PUZZLE_ID}/verify`);
    expect((init as Request).method ?? init.method).toBe('POST');
    expect((init as Request).credentials).toBe('include');
    const body = await (init as Request).clone().text();
    expect(JSON.parse(body)).toEqual({
      cells: [
        { row: 0, column: 1, letter: 'P' },
        { row: 0, column: 3, letter: 'G' },
      ],
    });
    expect(result).toEqual({ cells, secondsUntilNextVerify: 1800 });
  });

  it('throws VerifyRequestError(cooldown-active) on 429, reading secondsUntilNextVerify from the problem body', async () => {
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: vi.fn().mockResolvedValue(
        json(
          {
            type: 'https://bliss.example/errors/verify-cooldown-active',
            title: 'Verification cooldown active',
            status: 429,
            secondsUntilNextVerify: 942,
          },
          429,
          'application/problem+json',
        ),
      ),
    });
    try {
      await solver.verify(PUZZLE_ID, [{ row: 0, column: 1, letter: 'P' }]);
      expect.fail('expected VerifyRequestError to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(VerifyRequestError);
      const e = err as VerifyRequestError;
      expect(e.kind).toBe('cooldown-active');
      expect(e.secondsUntilNextVerify).toBe(942);
    }
  });

  it('throws VerifyRequestError(auth-required) on 401', async () => {
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: vi.fn().mockResolvedValue(
        json(
          {
            type: 'https://bliss.example/errors/auth-required',
            title: 'Authentification requise',
            status: 401,
            detail: 'Cette action nécessite une session valide.',
          },
          401,
          'application/problem+json',
        ),
      ),
    });
    try {
      await solver.verify(PUZZLE_ID, [{ row: 0, column: 1, letter: 'P' }]);
      expect.fail('expected VerifyRequestError to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(VerifyRequestError);
      expect((err as VerifyRequestError).kind).toBe('auth-required');
    }
  });

  it('throws VerifyRequestError(transient) on 5xx', async () => {
    const solver = createHttpPuzzleSolver({
      baseUrl: 'https://api.example.test',
      fetch: vi.fn().mockResolvedValue(
        json(
          { type: 'https://x/err', title: 'Upstream', status: 503 },
          503,
          'application/problem+json',
        ),
      ),
    });
    try {
      await solver.verify(PUZZLE_ID, [{ row: 0, column: 1, letter: 'P' }]);
      expect.fail('expected VerifyRequestError to throw');
    } catch (err) {
      expect(err).toBeInstanceOf(VerifyRequestError);
      expect((err as VerifyRequestError).kind).toBe('transient');
    }
  });
});
