import { fireEvent, render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { GridBoard } from './fixtures/gridBoard';

// `>` a clue, `#` a letter already found, `.` a letter to write.
const ROWS = [
  '>.##.',
  '>.##>',
  '>.>.#',
  '>.###',
];
const puzzle: Puzzle = {
  id: 'dead-end', title: 't', language: 'fr', width: 5, height: ROWS.length, hintsAllowed: 0, hintsRemaining: 0,
  cells: ROWS.flatMap((line, row) => [...line].map((mark, col) => (mark === '>'
    ? { kind: 'definition' as const, position: { row, col }, clues: [{ text: `Mot ${row}.${col}`, arrow: 'right' as const }] as const }
    : { kind: 'letter' as const, position: { row, col }, entry: '' }))),
};
const found = new Set(ROWS.flatMap((line, row) => [...line].flatMap((mark, col) => (mark === '#' ? [`${row},${col}`] : []))));

function press(from: readonly [number, number], arrow: string) {
  const { container } = render(<GridBoard puzzle={puzzle} validatedPositions={found} />);
  const cell = container.querySelector<HTMLInputElement>(`input[data-row="${from[0]}"][data-col="${from[1]}"]`)!;
  cell.focus();
  fireEvent.click(cell);
  fireEvent.keyDown(cell, { key: arrow });
  const { row, col } = (document.activeElement as HTMLElement).dataset;
  return [Number(row), Number(col)];
}

describe('arrows with nothing left to write straight ahead', () => {
  it('go to the nearest open cell on that side', () => {
    expect(press([0, 4], 'ArrowDown')).toEqual([2, 3]);
    expect(press([2, 3], 'ArrowUp')).toEqual([0, 4]);
  });

  it('still go straight, however far, when a cell is open there', () => {
    expect(press([0, 1], 'ArrowRight')).toEqual([0, 4]);
  });

  it('stay put when nothing is open on that side', () => {
    expect(press([3, 1], 'ArrowDown')).toEqual([3, 1]);
    expect(press([2, 1], 'ArrowLeft')).toEqual([2, 1]);
  });
});
