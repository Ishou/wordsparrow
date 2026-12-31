import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { nextClueToFill, openingClue, orderClues } from '@/ui/components/grid/orderClues';

// Three words of three letters, one under the other: rows 0 to 2, columns 1 to 3.
const puzzle = {
  id: 'g', title: 't', language: 'fr', width: 4, height: 3, hintsAllowed: 0, hintsRemaining: 0,
  cells: [0, 1, 2].flatMap((row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[1, 2, 3].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]),
} satisfies Puzzle;
const clues = orderClues(puzzle);
const filled = (...cells: string[]) => ({ row, col }: { row: number; col: number }) => cells.includes(`${row},${col}`);

describe('the clue a grid opens on', () => {
  it('is the first one on a new grid', () => {
    expect(openingClue(clues, filled())).toBe(0);
  });

  it('is the first one with a letter to find when nobody knows what was written last', () => {
    expect(openingClue(clues, filled('0,1', '0,2', '0,3'))).toBe(1);
  });

  it('is the word being written, before an earlier one still to find', () => {
    expect(openingClue(clues, filled('2,1', '2,2'), { row: 2, col: 2 })).toBe(2);
  });

  it('is the one after a word that was finished', () => {
    expect(openingClue(clues, filled('1,1', '1,2', '1,3'), { row: 1, col: 3 })).toBe(2);
  });

  it('goes back to the first clues when the last word was finished', () => {
    expect(openingClue(clues, filled('2,1', '2,2', '2,3'), { row: 2, col: 3 })).toBe(0);
  });

  it('is the first one again on a finished grid', () => {
    expect(openingClue(clues, () => true, { row: 1, col: 1 })).toBe(0);
  });

  it('is the first one not confirmed on a full grid', () => {
    expect(openingClue(clues, () => true, undefined, filled('0,1', '0,2', '0,3', '1,1'))).toBe(1);
  });
});

describe('the next clue to fill', () => {
  const first = ['0,1', '0,2', '0,3'];
  const second = ['1,1', '1,2', '1,3'];
  const third = ['2,1', '2,2', '2,3'];

  it('passes over the full words, not over one with a single letter left', () => {
    expect(nextClueToFill(clues, 0, filled(...first))).toBe(1);
    expect(nextClueToFill(clues, 0, filled(...first, ...second))).toBe(2);
    expect(nextClueToFill(clues, 0, filled(...first, '1,1', '1,2'))).toBe(1);
  });

  it('goes back to the start after the last clue', () => {
    expect(nextClueToFill(clues, 2, filled(...third))).toBe(0);
    expect(nextClueToFill(clues, 1, filled(...second, ...third))).toBe(0);
  });

  it('is none on a full grid', () => {
    expect(nextClueToFill(clues, 1, () => true)).toBeUndefined();
  });
});
