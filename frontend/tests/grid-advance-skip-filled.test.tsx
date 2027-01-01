import { render } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { GridBoard, click, inputAt, typeChar } from './fixtures/gridBoard';

// 5×2 grid: across word "across-2" at (1,1)-(1,4); (1,2) doubles as the first cell of a down word.
const L = (row: number, col: number): Cell => ({ kind: 'letter', position: { row, col }, entry: '' });
const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 2, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'a1', arrow: 'right' }] },
    L(0, 1),
    { kind: 'definition', position: { row: 0, col: 2 }, clues: [{ text: 'd1', arrow: 'down' }] },
    L(0, 3), L(0, 4),
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'a2', arrow: 'right' }] },
    L(1, 1), L(1, 2), L(1, 3), L(1, 4),
  ],
};


// Prefill a cell's value directly through the input path, then return focus to `home`.
function prefill(root: HTMLElement, row: number, col: number, ch: string, home: HTMLInputElement) {
  const target = inputAt(root, row, col)!;
  click(target);
  typeChar(target, ch);
  click(home);
}

describe('typing-advance skip-filled', () => {
  it('skip on: hops over a filled cell to the next empty one', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} skipFilledOnAdvance={() => true} />);
    const start = inputAt(container, 1, 1)!;
    prefill(container, 1, 2, 'x', start); // (1,2) now filled; focus back on (1,1)
    typeChar(start, 'a');
    expect(start.value).toBe('A');
    // (1,2) filled → cursor skips it and lands on the next empty cell (1,3).
    expect(document.activeElement).toBe(inputAt(container, 1, 3));
  });

  it('skip off (default): lands on the immediate next cell even when filled', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} />);
    const start = inputAt(container, 1, 1)!;
    prefill(container, 1, 2, 'x', start);
    typeChar(start, 'a');
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('skip on: falls back to the immediate next cell when all cells ahead are filled', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} skipFilledOnAdvance={() => true} />);
    const start = inputAt(container, 1, 1)!;
    prefill(container, 1, 2, 'x', start);
    prefill(container, 1, 3, 'y', start);
    prefill(container, 1, 4, 'z', start);
    typeChar(start, 'a');
    // No empty cell ahead → fall back to the immediate next (1,2).
    expect(document.activeElement).toBe(inputAt(container, 1, 2));
  });

  it('skip on: Android insertText path also skips filled cells', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} skipFilledOnAdvance={() => true} />);
    const start = inputAt(container, 1, 1)!;
    prefill(container, 1, 2, 'x', start);
    start.value = 'a';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'a', bubbles: true }));
    expect(document.activeElement).toBe(inputAt(container, 1, 3));
  });

  it('skip on: a word whose end is already there is completed, then corrected, cell after cell', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} skipFilledOnAdvance={() => true} />);
    const start = inputAt(container, 1, 1)!;
    const typeAll = (letters: string) => [...letters].forEach((letter) => typeChar(document.activeElement as HTMLInputElement, letter));
    const word = () => [1, 2, 3, 4].map((col) => inputAt(container, 1, col)!.value).join('');
    prefill(container, 1, 3, 'u', start);
    prefill(container, 1, 4, 'l', start);
    typeAll('se');
    expect([word(), document.activeElement]).toEqual(['SEUL', inputAt(container, 1, 3)]);
    click(start);
    typeAll('beau');
    expect([word(), document.activeElement]).toEqual(['BEAU', inputAt(container, 1, 4)]);
  });
});
