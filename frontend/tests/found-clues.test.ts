import { describe, expect, it } from 'vitest';
import { foundClues } from '@/ui/components/grid/foundClues';
import type { OrderedClue } from '@/ui/components/grid/orderClues';

const clue = (key: string, ...cells: [number, number][]) => ({ key, cells: cells.map(([row, col]) => ({ row, col })) }) as unknown as OrderedClue;
// Two clues in 0,0, one in 2,0.
const CLUES = [clue('0:0:right', [0, 1], [0, 2]), clue('0:0:down', [1, 0], [1, 1]), clue('2:0:right', [2, 1], [2, 2])];
const ROW_0 = ['0,1', '0,2'];
const ROW_1 = ['1,0', '1,1'];
const ROW_2 = ['2,1', '2,2'];

describe('foundClues', () => {
  it('waits for both words of a cell with two clues', () => {
    expect([...foundClues(CLUES, new Set(ROW_0)).solved]).toEqual([]);
    const both = foundClues(CLUES, new Set([...ROW_0, ...ROW_1]));
    expect([...both.solved]).toEqual(['0,0']);
    expect([...both.bloomed]).toEqual(['0,0']);
  });

  it('gives no flower to a word with a revealed letter', () => {
    const { solved, bloomed } = foundClues(CLUES, new Set([...ROW_0, ...ROW_1, ...ROW_2]), new Set(['2,2']));
    expect([...solved]).toEqual(['0,0', '2,0']);
    expect([...bloomed]).toEqual(['0,0']);
  });
});
