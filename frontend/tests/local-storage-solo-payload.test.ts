import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SoloModule = typeof import('@/infrastructure/session/localStorageSolo');

async function loadFresh(): Promise<SoloModule> {
  vi.resetModules();
  return await import('@/infrastructure/session/localStorageSolo');
}

const SESSION = '01234567-89ab-7000-8000-000000000000';
const PUZZLE_A = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const PUZZLE_B = '0190e3a4-7a2c-7c9e-8f1a-aaaaaaaaaaaa';

describe('localStorageSolo blob accessors (ADR-0075 sync)', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  it('loadSoloPayload returns an empty payload when nothing is stored', async () => {
    const { loadSoloPayload } = await loadFresh();
    expect(loadSoloPayload(SESSION, PUZZLE_A)).toEqual({
      entries: [],
      lockedCells: [],
      hintsUsed: 0,
      elapsedSeconds: 0,
    });
  });

  it('round-trips a full blob through replace + load', async () => {
    const { replaceSoloPayload, loadSoloPayload } = await loadFresh();
    const blob = {
      entries: [{ r: 0, c: 0, l: 'A' }],
      lockedCells: [{ r: 1, c: 1 }],
      hintsUsed: 2,
      elapsedSeconds: 137,
    };
    replaceSoloPayload(SESSION, PUZZLE_A, blob);
    expect(loadSoloPayload(SESSION, PUZZLE_A)).toEqual(blob);
  });

  it('reads a blob written by the cell-level helpers', async () => {
    const { saveSoloLetter, saveSoloLockedCell, recordSoloHintUsed, loadSoloPayload } =
      await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 2, 3, 'Z');
    saveSoloLockedCell(SESSION, PUZZLE_A, 2, 3);
    recordSoloHintUsed(SESSION, PUZZLE_A);
    expect(loadSoloPayload(SESSION, PUZZLE_A)).toEqual({
      entries: [{ r: 2, c: 3, l: 'Z' }],
      lockedCells: [{ r: 2, c: 3 }],
      hintsUsed: 1,
      elapsedSeconds: 0,
    });
  });

  it('round-trips elapsed seconds and survives other cell writes', async () => {
    const { saveSoloElapsed, loadSoloElapsed, saveSoloLetter, loadSoloPayload } =
      await loadFresh();
    saveSoloElapsed(SESSION, PUZZLE_A, 95);
    expect(loadSoloElapsed(SESSION, PUZZLE_A)).toBe(95);
    // A subsequent letter write must not drop the persisted elapsed time.
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
    expect(loadSoloPayload(SESSION, PUZZLE_A).elapsedSeconds).toBe(95);
  });

  it('persists elapsed time even when no letters are stored yet', async () => {
    const { saveSoloElapsed, listSoloPuzzleIds, loadSoloElapsed } = await loadFresh();
    saveSoloElapsed(SESSION, PUZZLE_A, 12);
    expect(listSoloPuzzleIds(SESSION)).toEqual([PUZZLE_A]);
    expect(loadSoloElapsed(SESSION, PUZZLE_A)).toBe(12);
  });

  it('coerces malformed stored elapsed to 0', async () => {
    const { loadSoloElapsed } = await loadFresh();
    window.localStorage.setItem(
      `bliss.solo.entries.${SESSION}`,
      JSON.stringify({ [PUZZLE_A]: { entries: [], elapsedSeconds: -5 } }),
    );
    expect(loadSoloElapsed(SESSION, PUZZLE_A)).toBe(0);
  });

  it('listSoloPuzzleIds enumerates puzzles with stored progress', async () => {
    const { saveSoloLetter, listSoloPuzzleIds } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
    saveSoloLetter(SESSION, PUZZLE_B, 0, 0, 'B');
    expect(listSoloPuzzleIds(SESSION).sort()).toEqual([PUZZLE_A, PUZZLE_B].sort());
  });

  it('clears the bucket when an empty payload is written', async () => {
    const { saveSoloLetter, replaceSoloPayload, listSoloPuzzleIds } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
    replaceSoloPayload(SESSION, PUZZLE_A, {
      entries: [],
      lockedCells: [],
      hintsUsed: 0,
      elapsedSeconds: 0,
    });
    expect(listSoloPuzzleIds(SESSION)).toEqual([]);
  });
});

describe('localStorageSolo cell times (ADR-0126)', () => {
  const NOON = Date.parse('2026-06-28T12:00:00.000Z');

  beforeEach(() => {
    window.localStorage.clear();
    vi.useFakeTimers({ now: NOON });
  });
  afterEach(() => {
    vi.useRealTimers();
    window.localStorage.clear();
  });

  it('stamps a letter, and leaves the others as they were', async () => {
    const { saveSoloLetter, saveSoloElapsed, recordSoloHintUsed, loadSoloPayload } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'P');
    vi.setSystemTime(NOON + 1_000);
    saveSoloLetter(SESSION, PUZZLE_A, 0, 1, 'Q');
    saveSoloElapsed(SESSION, PUZZLE_A, 42);
    recordSoloHintUsed(SESSION, PUZZLE_A);
    expect(loadSoloPayload(SESSION, PUZZLE_A).entries).toEqual([
      { r: 0, c: 0, l: 'P', t: NOON },
      { r: 0, c: 1, l: 'Q', t: NOON + 1_000 },
    ]);
  });

  it('survives a reload', async () => {
    const first = await loadFresh();
    first.saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'P');
    first.saveSoloLetter(SESSION, PUZZLE_A, 0, 1, 'Q');
    first.saveSoloLetter(SESSION, PUZZLE_A, 0, 1, null);
    const saved = first.loadSoloPayload(SESSION, PUZZLE_A);
    expect(saved.erased).toEqual([{ r: 0, c: 1, t: NOON + 2 }]);
    expect((await loadFresh()).loadSoloPayload(SESSION, PUZZLE_A)).toEqual(saved);
  });

  it('replaces a letter received from a device whose clock is ahead', async () => {
    const { replaceSoloPayload, saveSoloLetter, loadSoloPayload } = await loadFresh();
    replaceSoloPayload(SESSION, PUZZLE_A, {
      entries: [{ r: 0, c: 0, l: 'A', t: NOON + 60_000 }],
      lockedCells: [],
      hintsUsed: 0,
      elapsedSeconds: 0,
    });
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'B');
    expect(loadSoloPayload(SESSION, PUZZLE_A).entries).toEqual([{ r: 0, c: 0, l: 'B', t: NOON + 60_001 }]);
  });

  it('gives letters from the older formats the time of their grid', async () => {
    const { loadSoloPayload } = await loadFresh();
    const localUpdatedAt = '2026-06-28T10:00:00.000Z';
    const entries = [{ r: 0, c: 0, l: 'A' }];
    window.localStorage.setItem(
      `bliss.solo.entries.${SESSION}`,
      JSON.stringify({ [PUZZLE_A]: { entries, localUpdatedAt }, [PUZZLE_B]: { entries } }),
    );
    expect(loadSoloPayload(SESSION, PUZZLE_A).entries).toEqual([{ r: 0, c: 0, l: 'A', t: Date.parse(localUpdatedAt) }]);
    expect(loadSoloPayload(SESSION, PUZZLE_B).entries).toEqual([{ r: 0, c: 0, l: 'A', t: 0 }]);
    const c = 'one-value-per-grid';
    window.localStorage.setItem(`bliss.solo.grid.${SESSION}.${c}`, JSON.stringify({ e: [0, 0, 'A'], k: [], u: localUpdatedAt }));
    expect(loadSoloPayload(SESSION, c).entries).toEqual([{ r: 0, c: 0, l: 'A', t: Date.parse(localUpdatedAt) }]);
  });

  it('a locked letter keeps no time', async () => {
    const { saveSoloLetter, saveSoloLockedCell, loadSoloPayload } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
    saveSoloLockedCell(SESSION, PUZZLE_A, 0, 0);
    expect(loadSoloPayload(SESSION, PUZZLE_A).entries).toEqual([{ r: 0, c: 0, l: 'A' }]);
  });

  it('letters of the solution replace, lock and keep their mark after a reload', async () => {
    const { saveSoloLetter, revealSoloLetters } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'Z');
    revealSoloLetters(SESSION, PUZZLE_A, [{ row: 0, column: 0, letter: 'A' }, { row: 0, column: 1, letter: 'B' }]);
    const { loadSoloEntries, loadSoloLockedCells, loadSoloRevealedCells } = await loadFresh();
    expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([{ row: 0, column: 0, letter: 'A' }, { row: 0, column: 1, letter: 'B' }]);
    const cells = [{ row: 0, column: 0 }, { row: 0, column: 1 }];
    expect(loadSoloLockedCells(SESSION, PUZZLE_A)).toEqual(cells);
    expect(loadSoloRevealedCells(SESSION, PUZZLE_A)).toEqual(cells);
  });

  it('remembers help after a restart, whichever move follows', async () => {
    const { saveSoloLetter, revealSoloLetters, markSoloGridHelped, isSoloGridHelped, clearSoloEntriesForPuzzle, saveSoloElapsed } = await loadFresh();
    expect(isSoloGridHelped(SESSION, PUZZLE_A)).toBe(false);
    revealSoloLetters(SESSION, PUZZLE_A, [{ row: 0, column: 0, letter: 'A' }]);
    markSoloGridHelped(SESSION, PUZZLE_B);
    for (const id of [PUZZLE_A, PUZZLE_B]) {
      clearSoloEntriesForPuzzle(SESSION, id);
      saveSoloLetter(SESSION, id, 0, 1, 'B');
      saveSoloElapsed(SESSION, id, 5);
      saveSoloLetter(SESSION, id, 0, 1, null);
      expect((await loadFresh()).isSoloGridHelped(SESSION, id)).toBe(true);
    }
  });

  it('letters can be revealed in a grid that was started over', async () => {
    const { saveSoloLetter, clearSoloEntriesForPuzzle, revealSoloLetters, loadSoloRevealedCells } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'Z');
    clearSoloEntriesForPuzzle(SESSION, PUZZLE_A);
    revealSoloLetters(SESSION, PUZZLE_A, [{ row: 0, column: 0, letter: 'A' }]);
    expect(loadSoloRevealedCells(SESSION, PUZZLE_A)).toEqual([{ row: 0, column: 0 }]);
  });

  it('starting over keeps only the time it happened', async () => {
    const { saveSoloLetter, clearSoloEntriesForPuzzle, loadSoloPayload } = await loadFresh();
    saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
    clearSoloEntriesForPuzzle(SESSION, PUZZLE_A);
    expect(loadSoloPayload(SESSION, PUZZLE_A)).toEqual({
      entries: [],
      lockedCells: [],
      hintsUsed: 0,
      elapsedSeconds: 0,
      restartedAt: NOON + 1,
    });
  });
});
