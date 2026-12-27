import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type SoloModule = typeof import('@/infrastructure/session/localStorageSolo');

async function loadFresh(): Promise<SoloModule> {
  vi.resetModules();
  return await import('@/infrastructure/session/localStorageSolo');
}

const SESSION = '01234567-89ab-7000-8000-000000000000';
const KEY = `bliss.solo.entries.${SESSION}`;
const gridKey = (puzzleId: string): string => `bliss.solo.grid.${SESSION}.${puzzleId}`;
const PUZZLE_A = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const PUZZLE_B = '0190e3a4-7a2c-7c9e-8f1a-aaaaaaaaaaaa';

describe('localStorageSolo', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  afterEach(() => {
    window.localStorage.clear();
  });

  it('tells when a grid was last played, erasures included, while a letter keeps its time', async () => {
    const { loadSoloLastPlayed, saveSoloLetter, saveSoloLockedCell } = await loadFresh();
    const now = vi.spyOn(Date, 'now');
    try {
      expect(loadSoloLastPlayed(SESSION, PUZZLE_A)).toBeNull();
      now.mockReturnValue(1_000);
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_B, 0, 0, 'B');
      now.mockReturnValue(2_000);
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, null);
      saveSoloLockedCell(SESSION, PUZZLE_B, 0, 0);
      expect(loadSoloLastPlayed(SESSION, PUZZLE_A)).toBe(2_000);
      expect(loadSoloLastPlayed(SESSION, PUZZLE_B)).toBeNull();
    } finally {
      now.mockRestore();
    }
  });

  describe('one value per grid', () => {
    it('writes only the grid being played', async () => {
      const { saveSoloLetter } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_B, 0, 0, 'B');
      const setItem = vi.spyOn(Storage.prototype, 'setItem');
      try {
        saveSoloLetter(SESSION, PUZZLE_A, 0, 1, 'C');
        expect(setItem.mock.calls.map(([key]) => key)).toEqual([gridKey(PUZZLE_A)]);
      } finally {
        setItem.mockRestore();
      }
    });

    it('parses a grid once across many reads, and again when another tab wrote it', async () => {
      const { loadSoloEntries, saveSoloLetter } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_B, 0, 0, 'Z');
      window.localStorage.setItem(gridKey(PUZZLE_A), window.localStorage.getItem(gridKey(PUZZLE_B)) ?? '');
      const parse = vi.spyOn(JSON, 'parse');
      try {
        for (let i = 0; i < 50; i += 1) {
          expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([{ row: 0, column: 0, letter: 'Z' }]);
        }
        expect(parse).toHaveBeenCalledTimes(1);
      } finally {
        parse.mockRestore();
      }
    });

    it('fits thousands of finished grids', async () => {
      const { replaceSoloPayload } = await loadFresh();
      const cells = Array.from({ length: 132 }, (_, i) => ({ r: Math.floor(i / 11), c: i % 11 }));
      replaceSoloPayload(SESSION, PUZZLE_A, {
        entries: cells.map((cell) => ({ ...cell, l: 'A' })),
        lockedCells: cells,
        hintsUsed: 1,
        elapsedSeconds: 900,
      });
      expect(window.localStorage.getItem(gridKey(PUZZLE_A))?.length).toBeLessThan(2_000);
    });
  });

  describe('moving from the single value', () => {
    const old = {
      [PUZZLE_A]: {
        entries: [{ r: 0, c: 0, l: 'A' }],
        lockedCells: [{ r: 0, c: 0 }],
        hintsUsed: 2,
        elapsedSeconds: 30,
        localUpdatedAt: '2026-07-01T10:00:00.000Z',
      },
      [PUZZLE_B]: [{ r: 1, c: 1, l: 'B' }],
    };

    it('splits every grid and drops the old value', async () => {
      const { loadSoloPayload, listSoloPuzzleIds } = await loadFresh();
      window.localStorage.setItem(KEY, JSON.stringify(old));
      expect(listSoloPuzzleIds(SESSION).sort()).toEqual([PUZZLE_A, PUZZLE_B].sort());
      expect(loadSoloPayload(SESSION, PUZZLE_A)).toEqual({
        entries: [{ r: 0, c: 0, l: 'A' }],
        lockedCells: [{ r: 0, c: 0 }],
        hintsUsed: 2,
        elapsedSeconds: 30,
      });
      expect(loadSoloPayload(SESSION, PUZZLE_B).entries).toEqual([{ r: 1, c: 1, l: 'B', t: 0 }]);
      expect(window.localStorage.getItem(KEY)).toBeNull();
    });

    it('adds what a tab on the previous version wrote later', async () => {
      const { loadSoloEntries, saveSoloLetter } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      window.localStorage.setItem(KEY, JSON.stringify({ [PUZZLE_A]: { entries: [{ r: 0, c: 1, l: 'Z' }] } }));
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([
        { row: 0, column: 0, letter: 'A' },
        { row: 0, column: 1, letter: 'Z' },
      ]);
    });

    it('loses nothing when the browser is full', async () => {
      const first = await loadFresh();
      window.localStorage.setItem(KEY, JSON.stringify(old));
      const real = Storage.prototype.setItem;
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
        if (key === gridKey(PUZZLE_B)) throw new Error('quota');
        real.call(this, key, value);
      });
      try {
        expect(first.loadSoloEntries(SESSION, PUZZLE_A)).toHaveLength(1);
      } finally {
        setItem.mockRestore();
      }
      const later = await loadFresh();
      expect(later.loadSoloEntries(SESSION, PUZZLE_A)).toHaveLength(1);
      expect(later.loadSoloEntries(SESSION, PUZZLE_B)).toHaveLength(1);
    });
  });

  describe('storage refusals', () => {
    it('does not report a letter the browser refused to store', async () => {
      const { loadSoloEntries, saveSoloLetter } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      try {
        saveSoloLetter(SESSION, PUZZLE_A, 0, 1, 'B');
        saveSoloLetter(SESSION, PUZZLE_B, 0, 0, 'C');
      } finally {
        setItem.mockRestore();
      }
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([{ row: 0, column: 0, letter: 'A' }]);
      expect(loadSoloEntries(SESSION, PUZZLE_B)).toEqual([]);
    });
  });

  describe('loadSoloEntries', () => {
    it('returns an empty array when nothing has been stored', async () => {
      const { loadSoloEntries } = await loadFresh();
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
    });

    it('returns previously saved entries for the puzzle', async () => {
      const { saveSoloLetter, loadSoloEntries } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_A, 1, 2, 'B');

      const entries = loadSoloEntries(SESSION, PUZZLE_A);

      expect(entries).toEqual([
        { row: 0, column: 0, letter: 'A' },
        { row: 1, column: 2, letter: 'B' },
      ]);
    });

    it('isolates entries between puzzles', async () => {
      const { saveSoloLetter, loadSoloEntries } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_B, 1, 1, 'Z');

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([
        { row: 0, column: 0, letter: 'A' },
      ]);
      expect(loadSoloEntries(SESSION, PUZZLE_B)).toEqual([
        { row: 1, column: 1, letter: 'Z' },
      ]);
    });

    it('returns an empty array on a malformed store', async () => {
      const { loadSoloEntries } = await loadFresh();
      window.localStorage.setItem(KEY, '{not json');
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
    });

    it('skips entries that fail the shape check', async () => {
      const { loadSoloEntries } = await loadFresh();
      window.localStorage.setItem(
        KEY,
        JSON.stringify({
          [PUZZLE_A]: [
            { r: 0, c: 0, l: 'A' },
            { r: 1, c: 'oops', l: 'B' },
            { r: 2, c: 2, l: '' },
            { r: 3, c: 3 },
          ],
        }),
      );

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([
        { row: 0, column: 0, letter: 'A' },
      ]);
    });
  });

  describe('saveSoloLetter', () => {
    it('upserts existing positions instead of duplicating them', async () => {
      const { saveSoloLetter, loadSoloEntries } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'B');

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([
        { row: 0, column: 0, letter: 'B' },
      ]);
    });

    it('removes the entry when letter is null', async () => {
      const { saveSoloLetter, loadSoloEntries } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, null);

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
    });

    it('removes the entry when letter is the empty string', async () => {
      const { saveSoloLetter, loadSoloEntries } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, '');

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
    });

    it('remembers an emptied cell, but not a cell that was never filled', async () => {
      const { saveSoloLetter, loadSoloPayload } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 1, null);
      expect(window.localStorage.getItem(gridKey(PUZZLE_A))).toBeNull();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, null);
      expect(loadSoloPayload(SESSION, PUZZLE_A).erased).toEqual([{ r: 0, c: 0, t: expect.any(Number) }]);
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'B');
      expect(loadSoloPayload(SESSION, PUZZLE_A).erased).toBeUndefined();
    });
  });

  describe('clearSoloEntriesForPuzzle', () => {
    it('drops only the targeted puzzle', async () => {
      const { saveSoloLetter, loadSoloEntries, clearSoloEntriesForPuzzle } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      saveSoloLetter(SESSION, PUZZLE_B, 1, 1, 'Z');

      clearSoloEntriesForPuzzle(SESSION, PUZZLE_A);

      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
      expect(loadSoloEntries(SESSION, PUZZLE_B)).toEqual([
        { row: 1, column: 1, letter: 'Z' },
      ]);
    });

    it('is a no-op when the puzzle has no entries', async () => {
      const { loadSoloEntries, clearSoloEntriesForPuzzle } = await loadFresh();
      expect(() => clearSoloEntriesForPuzzle(SESSION, PUZZLE_A)).not.toThrow();
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([]);
    });
  });

  describe('hintsUsed persistence', () => {
    it('returns 0 when nothing has been recorded', async () => {
      const { loadSoloHintsUsed } = await loadFresh();
      expect(loadSoloHintsUsed(SESSION, PUZZLE_A)).toBe(0);
    });

    it('increments and survives a fresh read (page reload analog)', async () => {
      const { recordSoloHintUsed, loadSoloHintsUsed } = await loadFresh();
      recordSoloHintUsed(SESSION, PUZZLE_A);
      recordSoloHintUsed(SESSION, PUZZLE_A);
      expect(loadSoloHintsUsed(SESSION, PUZZLE_A)).toBe(2);
    });

    it('preserves entries and lockedCells when incremented', async () => {
      const { saveSoloLetter, recordSoloHintUsed, loadSoloEntries, loadSoloHintsUsed } = await loadFresh();
      saveSoloLetter(SESSION, PUZZLE_A, 0, 0, 'A');
      recordSoloHintUsed(SESSION, PUZZLE_A);
      expect(loadSoloEntries(SESSION, PUZZLE_A)).toEqual([{ row: 0, column: 0, letter: 'A' }]);
      expect(loadSoloHintsUsed(SESSION, PUZZLE_A)).toBe(1);
    });

    it('isolates hintsUsed between puzzles', async () => {
      const { recordSoloHintUsed, loadSoloHintsUsed } = await loadFresh();
      recordSoloHintUsed(SESSION, PUZZLE_A);
      expect(loadSoloHintsUsed(SESSION, PUZZLE_B)).toBe(0);
    });

    it('clearForPuzzle resets the hintsUsed counter', async () => {
      const { recordSoloHintUsed, clearSoloEntriesForPuzzle, loadSoloHintsUsed } = await loadFresh();
      recordSoloHintUsed(SESSION, PUZZLE_A);
      clearSoloEntriesForPuzzle(SESSION, PUZZLE_A);
      expect(loadSoloHintsUsed(SESSION, PUZZLE_A)).toBe(0);
    });
  });
});
