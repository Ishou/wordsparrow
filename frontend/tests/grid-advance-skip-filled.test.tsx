import { fireEvent, render } from '@testing-library/react';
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

  it('skip on: Android insertText path also skips filled cells', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} skipFilledOnAdvance={() => true} />);
    const start = inputAt(container, 1, 1)!;
    prefill(container, 1, 2, 'x', start);
    start.value = 'a';
    start.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: 'a', bubbles: true }));
    expect(document.activeElement).toBe(inputAt(container, 1, 3));
  });
});

describe.each([
  ['across', PUZZLE],
  ['down', { ...PUZZLE, width: PUZZLE.height, height: PUZZLE.width, cells: PUZZLE.cells.map(({ position: { row, col }, ...cell }) => ({ ...cell, position: { row: col, col: row }, ...(cell.kind === 'definition' ? { clues: cell.clues.map((clue) => ({ ...clue, arrow: clue.arrow === 'right' ? 'down' : 'right' })) } : {}) })) as unknown as Puzzle['cells'] }],
] as const)('the letter that completes a word, %s', (direction, puzzle) => {
  const at = (root: HTMLElement, i: number) => (direction === 'across' ? inputAt(root, 1, i) : inputAt(root, i, 1))!;
  const spelled = (root: HTMLElement) => [1, 2, 3, 4].map((i) => at(root, i).value || '_').join('');
  const byKey = (letters: string) => [...letters].forEach((letter) => typeChar(document.activeElement as HTMLInputElement, letter));
  const byInput = (letters: string) => [...letters].forEach((letter) => {
    const input = document.activeElement as HTMLInputElement;
    input.value += letter;
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertText', data: letter, bubbles: true }));
  });
  /** A full word, SEUL, then a hole on its second letter, in hand. */
  const withHole = (skip = true) => {
    const { container } = render(<GridBoard puzzle={puzzle} skipFilledOnAdvance={() => skip} />);
    click(at(container, 1));
    byKey('SEUL');
    expect(spelled(container)).toBe('SEUL');
    click(at(container, 2));
    fireEvent.keyDown(at(container, 2), { key: 'Delete' });
    expect(spelled(container)).toBe('S_UL');
    return container;
  };

  it.each([['typed', byKey], ['from the keyboard of the phone', byInput]] as const)('keeps the cursor, and one too many replaces only itself, %s', (_, type) => {
    const root = withHole();
    type('e');
    expect([spelled(root), document.activeElement]).toEqual(['SEUL', at(root, 2)]);
    type('zi');
    expect([spelled(root), document.activeElement]).toEqual(['SIUL', at(root, 2)]);
  });

  it.each([['typed', byKey], ['from the keyboard of the phone', byInput]] as const)('lets the rest of the word be written over itself, %s', (_, type) => {
    const root = withHole();
    type('eul');
    expect([spelled(root), document.activeElement]).toEqual(['SEUL', at(root, 4)]);
  });

  it.each([['typed', byKey], ['from the keyboard of the phone', byInput]] as const)('takes another word typed over it from the cell just filled, %s', (_, type) => {
    const root = withHole();
    type('e');
    click(at(root, 1));
    fireEvent.keyDown(at(root, 1), { key: 'Delete' });
    type('s');
    expect([spelled(root), document.activeElement]).toEqual(['SEUL', at(root, 1)]);
    type('beau');
    expect([spelled(root), document.activeElement]).toEqual(['BEAU', at(root, 4)]);
  });

  it('keeps a slip when the letter typed next is the one that follows, as in a double', () => {
    const root = withHole();
    byKey('ku');
    expect([spelled(root), document.activeElement]).toEqual(['SKUL', at(root, 4)]);
  });

  it('erases it, steps back, and fills it again', () => {
    const root = withHole();
    byKey('e');
    fireEvent.keyDown(document.activeElement!, { key: 'Backspace' });
    expect([spelled(root), document.activeElement]).toEqual(['S_UL', at(root, 1)]);
    byKey('se');
    expect([spelled(root), document.activeElement]).toEqual(['SEUL', at(root, 2)]);
  });

  it('leaves a full word to be written again from its start, and forgets the cell once left', () => {
    const root = withHole();
    byKey('e');
    click(at(root, 1));
    byKey('n');
    expect(document.activeElement).toBe(at(root, 2));
    byKey('o');
    expect([spelled(root), document.activeElement]).toEqual(['NOUL', at(root, 3)]);
  });

  it('goes on to the next cell for a player who does not skip the filled ones', () => {
    const root = withHole(false);
    byKey('e');
    expect(document.activeElement).toBe(at(root, 3));
  });

  it('takes no pasted word', () => {
    const root = withHole();
    const input = at(root, 2);
    input.value = 'EUL';
    input.dispatchEvent(new InputEvent('input', { inputType: 'insertFromPaste', bubbles: true }));
    expect([spelled(root), document.activeElement]).toEqual(['S_UL', input]);
  });
});
