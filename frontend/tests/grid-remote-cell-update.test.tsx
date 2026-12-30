import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import type { GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { click, GridBoard, inputAt } from './fixtures/gridBoard';

const L = (row: number, col: number): Cell =>
  ({ kind: 'letter', position: { row, col }, entry: '' });

const TEST_PUZZLE: Puzzle = {
  id: 'test', title: 'test', language: 'fr', width: 5, height: 4, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'across-1', arrow: 'right' }] },
    L(0, 1),
    { kind: 'definition', position: { row: 0, col: 2 }, clues: [{ text: 'down-1', arrow: 'down' }] },
    L(0, 3), L(0, 4),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'across-2', arrow: 'right' }] },
    L(1, 1), L(1, 2), L(1, 3), L(1, 4),
    L(2, 0), L(2, 1), L(2, 2), L(2, 3), L(2, 4),
    L(3, 0),
    { kind: 'block', position: { row: 3, col: 1 } },
    L(3, 2), L(3, 3), L(3, 4),
  ],
};

function open() {
  const onCellChange = vi.fn();
  const hold: { nav?: GridNavigation } = {};
  const { container } = render(<GridBoard puzzle={TEST_PUZZLE} onCellChange={onCellChange} hold={hold} />);
  const receive = (row: number, col: number, letter: string | null) => act(() => hold.nav!.applyRemoteCellUpdate(row, col, letter));
  return { container, onCellChange, receive };
}

describe('a letter another player writes', () => {
  it('goes into its cell, and out of it', () => {
    const { container, receive } = open();
    receive(2, 3, 'Z');
    expect(inputAt(container, 2, 3)!.value).toBe('Z');
    receive(2, 3, null);
    expect(inputAt(container, 2, 3)!.value).toBe('');
  });

  it('is not sent back to the server', () => {
    const { onCellChange, receive } = open();
    receive(1, 1, 'R');
    receive(1, 1, null);
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('leaves the cursor of this player where it is', () => {
    const { container, receive } = open();
    click(inputAt(container, 1, 1)!);
    receive(2, 4, 'Q');
    expect(document.activeElement).toBe(inputAt(container, 1, 1));
    expect(inputAt(container, 2, 4)!.value).toBe('Q');
  });

  it('is the letter of the cell: written again here, nothing is sent', () => {
    const { container, onCellChange, receive } = open();
    receive(1, 1, 'L');
    const start = inputAt(container, 1, 1)!;
    click(start);
    // The way a phone writes.
    start.value = 'l';
    act(() => { start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'l', bubbles: true })); });
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it('is ignored where the grid has no letter', () => {
    const { container, receive } = open();
    receive(3, 1, 'X');
    receive(10, 10, 'Y');
    expect([...container.querySelectorAll('input')].map(({ value }) => value).join('')).toBe('');
  });
});
