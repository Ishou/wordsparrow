import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';

const puzzle: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 3, height: 2, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'haut', arrow: 'right' }] },
    { kind: 'letter', position: { row: 0, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 0, col: 2 }, entry: '' },
    { kind: 'definition', position: { row: 1, col: 0 }, clues: [{ text: 'bas', arrow: 'right' }] },
    { kind: 'letter', position: { row: 1, col: 1 }, entry: '' },
    { kind: 'letter', position: { row: 1, col: 2 }, entry: '' },
  ],
};

function open({ locked = '', pending = false }: { readonly locked?: string; readonly pending?: boolean } = {}) {
  const onCellChange = vi.fn();
  const live: { nav?: GridNavigation } = {};
  function Screen() {
    const nav = useGridNavigation(puzzle, { onCellChange, isInputLocked: () => pending, isCellValidated: (row, col) => locked === `${row},${col}` });
    live.nav = nav;
    return <PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={new Set(locked ? [locked] : [])} entryAt={new Map()} />;
  }
  render(<AnnouncerProvider><Screen /></AnnouncerProvider>);
  const cell = (row: number, col: number) => within(screen.getByRole('group', { name: 'Grille' })).getByRole('textbox', { name: `Ligne ${row + 1}, colonne ${col + 1}` });
  act(() => {
    live.nav!.applyRemoteCellUpdate(0, 1, 'A');
    live.nav!.applyRemoteCellUpdate(0, 2, 'B');
  });
  onCellChange.mockClear();
  const press = (row: number, col: number, key: string, shiftKey = false) => {
    act(() => cell(row, col).focus());
    return fireEvent.keyDown(cell(row, col), { key, shiftKey });
  };
  return { cell, press, onCellChange, letterAt: (row: number, col: number) => live.nav!.getEntryAt(row, col) };
}

describe('Delete in the grid', () => {
  it('erases the letter and keeps the cursor on its cell, where Backspace steps back', () => {
    const { cell, press, onCellChange, letterAt } = open();
    expect(press(0, 2, 'Delete')).toBe(false);
    expect(cell(0, 2)).toHaveValue('');
    expect(cell(0, 2)).toHaveFocus();
    expect(letterAt(0, 2)).toBe('');
    expect(onCellChange).toHaveBeenCalledExactlyOnceWith(0, 2, null);
    press(0, 2, 'Backspace');
    expect(cell(0, 1)).toHaveFocus();
  });

  it('does nothing on an empty cell', () => {
    const { cell, press, onCellChange, letterAt } = open();
    press(1, 2, 'Delete');
    expect(cell(1, 2)).toHaveFocus();
    expect(letterAt(0, 1) + letterAt(0, 2)).toBe('AB');
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it.each([['a checked letter', { locked: '0,2' }], ['a grid being checked', { pending: true }]])('leaves %s alone', (_, state) => {
    const { cell, press, onCellChange } = open(state);
    expect(press(0, 2, 'Delete')).toBe(false);
    expect(cell(0, 2)).toHaveValue('B');
    expect(cell(0, 2)).toHaveFocus();
    expect(onCellChange).not.toHaveBeenCalled();
  });
});

it('goes back to the previous word with Shift + Tab', () => {
  const { cell, press } = open();
  press(1, 2, 'Tab', true);
  expect(cell(0, 1)).toHaveFocus();
});
