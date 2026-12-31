import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { PopUpGrid } from '@/ui/page/PopUpGrid';
import { placeOfPart } from '@/ui/play/useFinale';
import { CELL, cellCentre, partOf, popUpLayout, startOf } from '@/ui/page/popUp';
import { FRENCH, LETTERS } from './frenchGrid';

describe('the card a finished grid opens into', () => {
  it.each([[5, 5], [6, 5], [3, 2]])('shows the whole board of %i × %i, the nearest row the largest', (columns, rows) => {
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

  it('shows a part of the grid where two whole words cross, their clues in view', () => {
    const { col, row, columns, rows, chosen, written, flowers } = partOf(FRENCH);
    expect([columns, rows]).toEqual([6, 5]);
    expect(partOf(FRENCH)).toEqual({ col, row, columns, rows, chosen, written, flowers });
    const at = new Map(LETTERS.map((l) => [`${l.row},${l.column}`, l.letter]));
    expect([...chosen].map((key) => at.get(key)).join('')).toBe('TROUEJDO');
    for (const key of chosen) expect(written).toContain(key);
    for (const flower of flowers) expect(written).not.toContain(`${flower.row},${flower.col}`);
  });

  it('never leaves the grid, however small or large', () => {
    for (const [width, height] of [[1, 1], [3, 2], [5, 5], [28, 20]] as const) {
      const puzzle: Puzzle = { ...FRENCH, width, height, cells: Array.from({ length: width * height }, (_, i) => ({ kind: 'letter', position: { row: Math.floor(i / width), col: i % width }, entry: '' })) };
      const { col, row, columns, rows } = partOf(puzzle);
      expect([columns, rows]).toEqual([Math.min(6, width), Math.min(5, height)]);
      expect(col + columns).toBeLessThanOrEqual(width);
      expect(row + rows).toBeLessThanOrEqual(height);
    }
  });

  it('starts from where its cells were on the board', () => {
    expect(placeOfPart(new DOMRect(10, 20, 500, 500), [4, 5, 6, 10])).toMatchObject({ left: 210, top: 270, width: 300 });
  });

  it('draws the arrow of every clue it shows', () => {
    const { container } = render(<PopUpGrid puzzle={FRENCH} letters={LETTERS} />);
    expect(container.querySelectorAll('[data-floor] [data-arrow]')).toHaveLength(container.querySelectorAll('[data-defcell] > div').length);
  });

  it('writes whole words alone, the two that cross apart from the others, and each clue as on the board', () => {
    const { container } = render(<PopUpGrid puzzle={FRENCH} letters={LETTERS} />);
    const { chosen, written } = partOf(FRENCH);
    expect(container.querySelectorAll('[data-cell-state="activeWord"]')).toHaveLength(chosen.size);
    expect(container.querySelectorAll('[data-cell-state="filled"]')).toHaveLength(written.size - chosen.size);
    expect(container.querySelectorAll('[data-cell-state="empty"]:not(:empty) > span')).toHaveLength(0);
    expect(container.querySelectorAll('[data-defcell]')).toHaveLength(30 - container.querySelectorAll('[data-cell]').length);
  });

  it('gives each letter of a group the colour of its finder, and shows as many finders as it can', () => {
    const seatAt = new Map(LETTERS.map(({ row, column }) => [`${row},${column}`, Math.floor(row / 2) + (column > 4 ? 4 : 0)]));
    const { written } = partOf(FRENCH, seatAt);
    const { container } = render(<PopUpGrid puzzle={FRENCH} letters={LETTERS} seatAt={seatAt} />);
    expect([...container.querySelectorAll('[data-seat]')].map((cell) => Number(cell.getAttribute('data-seat'))).sort()).toEqual([...written].map((key) => seatAt.get(key)).sort());
    const finders = (part: ReadonlySet<string>) => new Set([...part].map((key) => seatAt.get(key))).size;
    expect(finders(written)).toBeGreaterThanOrEqual(finders(partOf(FRENCH).written));
    expect(container.querySelectorAll('[data-cell-state="activeWord"]')).toHaveLength(0);
  });

  it.each([
    ['right', { row: 2, col: 4 }],
    ['down', { row: 3, col: 3 }],
    ['right-down', { row: 2, col: 4 }],
    ['down-right', { row: 3, col: 3 }],
  ] as const)('finds the first cell of a word from its arrow: %s', (arrow, start) => {
    expect(startOf({ row: 2, col: 3 }, arrow)).toEqual(start);
  });

  it('leaves the room of a clue that points out of view to the other one, in the colour of its author', () => {
    // Two words cross in the first five rows, so the sixth, where the first clue goes down, is out of view.
    const puzzle: Puzzle = {
      ...FRENCH, width: 6, height: 6,
      cells: Array.from({ length: 36 }, (_, i): Cell => {
        const position = { row: Math.floor(i / 6), col: i % 6 };
        if (position.row === 4 && position.col === 3) return { kind: 'definition', position, clues: [{ text: 'Vers le bas', arrow: 'down' }, { text: 'Vers la droite', arrow: 'right', byAuthor: true }] };
        if (position.row === 0 && position.col === 0) return { kind: 'definition', position, clues: [{ text: 'Mot', arrow: 'right' }, { text: 'Autre', arrow: 'right-down' }] };
        if (position.row === 5 && position.col === 1) return { kind: 'block', position };
        return { kind: 'letter', position, entry: '' };
      }),
    };
    expect(partOf(puzzle)).toMatchObject({ row: 0, rows: 5 });
    const { container } = render(<PopUpGrid puzzle={puzzle} letters={[]} />);
    const parts = [...container.querySelectorAll('[data-defcell]')[1]!.children];
    expect(parts).toHaveLength(1);
    expect(parts[0]).toHaveTextContent('Vers la droite');
    expect(parts[0]).toHaveClass('bg-c_ws.authorClue');
  });

  it('is in bud everywhere when the grid was finished with help', () => {
    const { container } = render(<PopUpGrid puzzle={FRENCH} letters={LETTERS} inBud />);
    expect(container.querySelectorAll('[data-flower]')).toHaveLength(0);
    expect(container.querySelectorAll('[data-bud]')).toHaveLength(partOf(FRENCH).flowers.length);
  });
});
