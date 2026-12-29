import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { posKey } from '@/ui/components/grid/playLayout';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';

// Three words of four letters, one under the other, crossed by one word down through column 4.
const across = [1, 2, 3].flatMap((row) => [
  { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `mot ${row}`, arrow: 'right' as const }] as const },
  ...[1, 2, 3, 4].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
]);
const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 4, hintsAllowed: 0, hintsRemaining: 0,
  cells: [{ kind: 'definition', position: { row: 0, col: 4 }, clues: [{ text: 'descente', arrow: 'down' }] }, ...across],
};
// Two words of two letters on each row.
const TWO_BY_TWO: Puzzle = {
  ...PUZZLE, width: 6, height: 2,
  cells: [['en main', 'à côté'], ['dessous', 'loin']].flatMap((texts, row) => texts.flatMap((text, half) => [
    { kind: 'definition' as const, position: { row, col: half * 3 }, clues: [{ text, arrow: 'right' as const }] as const },
    ...[1, 2].map((i) => ({ kind: 'letter' as const, position: { row, col: half * 3 + i }, entry: '' })),
  ])),
};
const word = (row: number) => [1, 2, 3, 4].map((col) => posKey(row, col));

const cell = (row: number, col: number) => screen.getByRole('textbox', { name: `Ligne ${row + 1}, colonne ${col + 1}` });
const letters = (row: number) => [1, 2, 3, 4].map((col) => (cell(row, col) as HTMLInputElement).value || '.').join('');
const press = (...keys: string[]) => keys.forEach((key) => fireEvent.keyDown(document.activeElement!, { key }));

function open({ skipFilled = true, puzzle = PUZZLE } = {}) {
  const game: { nav?: GridNavigation; lock?: (keys: ReadonlyArray<string>) => void } = {};
  function Game() {
    const [locked, setLocked] = useState<ReadonlySet<string>>(() => new Set());
    const nav = useGridNavigation(puzzle, { isCellValidated: (row, col) => locked.has(posKey(row, col)), skipFilledOnAdvance: () => skipFilled });
    game.nav = nav;
    game.lock = (keys) => setLocked((before) => new Set([...before, ...keys]));
    return <PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={locked} entryAt={new Map()} />;
  }
  render(<AnnouncerProvider><Game /></AnnouncerProvider>);
  return {
    lock: (...keys: string[]) => act(() => game.lock!(keys)),
    take: (row: number, col: number, direction: 'across' | 'down' = 'across') => act(() => game.nav!.goTo({ row, col }, direction)),
    fill: (row: number, text: string) => act(() => [...text].forEach((letter, i) => letter !== '.' && game.nav!.applyRemoteCellUpdate(row, i + 1, letter))),
    clue: () => game.nav!.currentClue?.clue.text,
  };
}

describe('the cursor after a word is found', () => {
  it('stays on its cell, where letters and Backspace do nothing', () => {
    const { take, lock, clue } = open();
    take(1, 1);
    press(...'ABCD');
    lock(...word(1));
    press('Z', 'D', 'Backspace', 'Backspace', 'Delete');
    expect([letters(1), letters(2)]).toEqual(['ABCD', '....']);
    expect(cell(1, 4)).toHaveFocus();
    expect(clue()).toBe('mot 1');
  });

  it('stays in the middle of the word too, when its last letter was there', () => {
    const { take, lock } = open();
    take(1, 2);
    lock(...word(1));
    press('Z', 'Backspace');
    expect(cell(1, 2)).toHaveFocus();
  });

  it('goes over the found words with Tab and Shift+Tab', () => {
    const { take, lock, clue } = open();
    take(1, 4, 'down');
    lock(...word(2));
    press('Tab');
    expect(clue()).toBe('mot 3');
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(clue()).toBe('descente');
  });

  it('goes to the next word with Tab when all are found', () => {
    const { take, lock, clue } = open();
    take(2, 4);
    lock(...word(1), ...word(2), ...word(3));
    press('Tab');
    expect(clue()).toBe('mot 3');
  });

  it('goes over the found letters with the arrow keys', () => {
    const { take, lock } = open();
    take(1, 2, 'down');
    lock(...word(2));
    press('ArrowDown', 'ArrowDown');
    expect(cell(3, 2)).toHaveFocus();
  });

  it('is drawn stronger than the rest of the word, and leaves with the player', () => {
    const { take, lock } = open();
    const cursors = () => [...document.querySelectorAll('[data-in-hand]')].map((el) => el.parentElement!.dataset.col);
    take(1, 2);
    expect(cursors()).toEqual([]);
    lock(...word(1));
    expect(cursors()).toEqual(['2']);
    expect(document.querySelectorAll('[data-selected]')).toHaveLength(4);
    press('Tab');
    expect(cursors()).toEqual([]);
  });

  it.each([['x', [0, 5]], ['ArrowRight', [0, 4]], ['ArrowDown', [1, 4]]])('stops on a definition left to find, then goes on with « %s »', (then, [row, col]) => {
    const { take, lock, clue } = open({ puzzle: TWO_BY_TWO });
    take(0, 1);
    press('A', 'B');
    lock('0,1', '0,2');
    press('ArrowRight');
    expect(document.querySelector('[data-defcell][data-in-hand]')).toHaveTextContent('à côté');
    expect(clue()).toBe('à côté');
    press(then);
    expect(cell(row!, col!)).toHaveFocus();
    expect(cell(0, 4)).toHaveValue(then === 'x' ? 'X' : '');
  });

  it('goes to the nearest open cell when nothing is left straight ahead', () => {
    const { take, lock } = open();
    take(1, 1);
    lock(...word(1), ...word(2));
    press('ArrowRight');
    expect(cell(3, 2)).toHaveFocus();
  });

  it('writes the crossing word from a found letter, in its next open cell', () => {
    const { take, lock, clue } = open();
    take(1, 1);
    press(...'ABCD');
    lock(...word(1));
    press(' ', 'X');
    expect(clue()).toBe('descente');
    expect([letters(1), letters(2)]).toEqual(['ABCD', '...X']);
    expect(cell(3, 4)).toHaveFocus();
  });
});

describe('a found letter inside a word being written', () => {
  it.each([[true], [false]])('is passed over, both ways (full cells passed over: %s)', (skipFilled) => {
    const { take, lock, fill } = open({ skipFilled });
    fill(1, '.B..');
    lock('1,2');
    take(1, 1);
    press('A', 'C');
    expect(letters(1)).toBe('ABC.');
    expect(cell(1, 4)).toHaveFocus();
    press('Backspace', 'Backspace');
    expect(letters(1)).toBe('.B..');
    expect(cell(1, 1)).toHaveFocus();
  });

  it('does not take the letter typed for it just after another player found it', () => {
    const { take, lock, fill } = open();
    take(1, 2);
    fill(1, '.B..');
    lock('1,2');
    expect(cell(1, 2)).toHaveFocus();
    press('B', 'C');
    expect(letters(1)).toBe('.BC.');
  });

  it('keeps the cursor on the last open cell when only found letters follow', () => {
    const { take, lock, fill } = open({ skipFilled: false });
    fill(1, '...D');
    lock('1,4');
    take(1, 3);
    press('C');
    expect(cell(1, 3)).toHaveFocus();
  });
});
