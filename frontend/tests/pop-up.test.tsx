import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { PopUpGrid } from '@/ui/page/PopUpGrid';
import { CELL, cellCentre, plant, popUpLayout } from '@/ui/page/popUp';

const grid = (rows: readonly string[]): Puzzle => ({
  id: 'g', title: 't', language: 'fr', width: rows[0]!.length, height: rows.length, hintsAllowed: 0, hintsRemaining: 0,
  cells: rows.flatMap((line, row) => [...line].map((kind, col) => (kind === '#' ? { kind: 'definition', position: { row, col }, clues: [{ text: 'Mot', arrow: 'right' }] } as const : { kind: 'letter', position: { row, col }, entry: '' } as const))),
});
const DAILY = grid(['#.#.#.#.', '..#.....', '##......', '.....#..', '#.....#.', '...#....', '#...#..#', '..#.....', '#.......', '...#....']);

describe('the card a finished grid opens into', () => {
  it.each([[5, 5], [8, 10], [15, 12], [28, 20]])('shows the whole board of %i × %i, the nearest row the largest', (columns, rows) => {
    const { board, width, height, fold, seen } = popUpLayout(columns, rows);
    const [far, near] = [seen(0, 0), seen(0, board.height)];
    expect(far).toMatchObject({ y: fold, zoom: 1 });
    expect(near.x).toBeCloseTo(0);
    expect(seen(board.width, board.height).x).toBeCloseTo(width);
    expect(near.y).toBeLessThan(height);
    expect(near.zoom).toBeGreaterThan(1);
    expect(near.zoom).toBeLessThan(1.45);
    // The first row is the hardest to read: its cells stay more than half as tall as wide.
    expect(seen(0, cellCentre(0) + CELL / 2).y - seen(0, cellCentre(0) - CELL / 2).y).toBeGreaterThan(CELL / 2);
  });

  it('plants its tree on a definition of the first row, on the right, and only a few flowers elsewhere', () => {
    const { tree, treeInFlower, flowers } = plant(DAILY);
    expect(tree).toEqual({ row: 0, col: 6 });
    expect(treeInFlower).toBe(true);
    expect(flowers).toHaveLength(4);
    expect(new Set(flowers.map(({ row }) => row)).size).toBe(4);
    expect(flowers).not.toContain(tree);
  });

  it('never covers a letter: without a definition above, the tree stands behind the board', () => {
    expect(plant(grid(['...', '.#.'])).tree).toBeUndefined();
  });

  it('keeps the colours of a group instead of the flowers, and the letters of the player', () => {
    const { container } = render(<PopUpGrid puzzle={DAILY} letters={[{ row: 0, column: 1, letter: 'N' }]} seatAt={new Map([['0,1', 2]])} />);
    expect(container.querySelectorAll('[data-flower]:not([data-tree])')).toHaveLength(0);
    expect(container.querySelector('[data-seat="2"]')).toHaveTextContent('N');
  });

  it('is in bud everywhere when the grid was finished with help', () => {
    const { container } = render(<PopUpGrid puzzle={DAILY} letters={[]} inBud />);
    expect(container.querySelectorAll('[data-flower]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-bud]')).toHaveLength(4);
  });
});
