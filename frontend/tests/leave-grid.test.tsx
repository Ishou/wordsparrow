import { act, fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';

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
const ALL = new Set(['0,1', '0,2', '1,1', '1,2']);

function Screen({ found, clueKey }: { readonly found: ReadonlySet<string>; readonly clueKey?: string }) {
  const nav = useGridNavigation(puzzle, { isCellValidated: (row, col) => found.has(`${row},${col}`) });
  return (
    <>
      <button type="button" data-way-back>Retour</button>
      <button type="button">Suivante</button>
      <input aria-label="Ouvert par-dessus" onKeyDown={(event) => event.preventDefault()} />
      <PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={found} entryAt={new Map()} clueKey={clueKey} />
    </>
  );
}

const open = (props: { readonly found?: ReadonlySet<string>; readonly clueKey?: string } = {}) =>
  render(<AnnouncerProvider><Screen found={new Set()} {...props} /></AnnouncerProvider>);
const letter = (row: number, column: number) => screen.getByRole('textbox', { name: `Ligne ${row}, colonne ${column}` });
const button = (name: string) => screen.getByRole('button', { name });
const press = (key: string, more = {}) => fireEvent.keyDown(document.activeElement!, { key, ...more });
const reachedByTab = () => screen.getAllByRole('textbox', { name: /^Ligne/ }).filter((cell) => cell.tabIndex === 0);

describe('leaving the grid with the keyboard (WCAG 2.1.2)', () => {
  it('goes to the way back on Escape', () => {
    open();
    act(() => letter(1, 2).focus());
    press('Escape');
    expect(button('Retour')).toHaveFocus();
  });

  it.each(['Retour', 'Suivante'])('comes back to the same letter on Escape, from « %s »', (name) => {
    open();
    act(() => letter(2, 3).focus());
    press('Escape');
    act(() => button(name).focus());
    press('Escape');
    expect(letter(2, 3)).toHaveFocus();
  });

  it('leaves Escape to what is open over the page', () => {
    open();
    act(() => letter(1, 2).focus());
    const over = screen.getByLabelText('Ouvert par-dessus');
    act(() => over.focus());
    press('Escape');
    expect(over).toHaveFocus();
  });

  it('lets letters and arrows do nothing outside of it', () => {
    open();
    act(() => letter(1, 2).focus());
    press('Escape');
    for (const key of ['A', 'ArrowDown', 'Backspace']) press(key);
    expect(button('Retour')).toHaveFocus();
    expect(letter(1, 2)).toHaveValue('');
    expect(reachedByTab()).toEqual([letter(1, 2)]);
  });

  it('keeps Tab and Enter moving between words', () => {
    open();
    act(() => letter(1, 2).focus());
    press('Tab');
    expect(letter(2, 2)).toHaveFocus();
    press('Enter', { shiftKey: true });
    expect(letter(1, 2)).toHaveFocus();
  });

  it('tells screen readers about the way out and back when they enter the grid', () => {
    open();
    expect(screen.getByRole('group', { name: 'Grille' })).toHaveAccessibleDescription('Tab ou Entrée : mot suivant. Échap : sortir de la grille, encore Échap : y revenir.');
  });
});

describe('one stop for Tab in the grid', () => {
  it('is the letter in hand, wherever it goes', () => {
    open();
    act(() => letter(1, 2).focus());
    expect(reachedByTab()).toEqual([letter(1, 2)]);
    press('A');
    expect(reachedByTab()).toEqual([letter(1, 3)]);
    press('Tab');
    expect(reachedByTab()).toEqual([letter(2, 2)]);
  });

  it('is the letter the clue on show waits for when none is in hand yet', () => {
    open({ clueKey: '1:0:right' });
    expect(reachedByTab()).toEqual([letter(2, 2)]);
  });

  it('stays the letter in hand once it is found, and exists in a finished grid', () => {
    const { rerender } = open();
    act(() => letter(2, 3).focus());
    rerender(<AnnouncerProvider><Screen found={ALL} /></AnnouncerProvider>);
    expect(reachedByTab()).toEqual([letter(2, 3)]);
    press('Escape');
    press('Escape');
    expect(letter(2, 3)).toHaveFocus();
  });

  it('is there in a grid opened finished', () => {
    open({ found: ALL });
    expect(reachedByTab()).toHaveLength(1);
  });
});
