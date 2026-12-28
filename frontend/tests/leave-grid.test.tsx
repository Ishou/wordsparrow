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

function Screen({ after }: { readonly after: boolean }) {
  const nav = useGridNavigation(puzzle, {});
  return (
    <>
      <button type="button">Retour</button>
      <PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={new Set()} entryAt={new Map()} />
      {after ? <><button type="button" disabled>Vérifier</button><button type="button">Suivante</button></> : null}
    </>
  );
}

const open = (after = true) => {
  render(<AnnouncerProvider><Screen after={after} /></AnnouncerProvider>);
  const cell = screen.getByRole('textbox', { name: 'Ligne 1, colonne 2' });
  act(() => cell.focus());
  return cell;
};

describe('leaving the grid with the keyboard (WCAG 2.1.2)', () => {
  it('goes to the next control on Escape', () => {
    fireEvent.keyDown(open(), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Suivante' })).toHaveFocus();
  });

  it('goes back to the control before when nothing follows', () => {
    fireEvent.keyDown(open(false), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Retour' })).toHaveFocus();
  });

  it('keeps Tab and Enter moving between words', () => {
    fireEvent.keyDown(open(), { key: 'Tab' });
    const second = screen.getByRole('textbox', { name: 'Ligne 2, colonne 2' });
    expect(second).toHaveFocus();
    fireEvent.keyDown(second, { key: 'Enter', shiftKey: true });
    expect(screen.getByRole('textbox', { name: 'Ligne 1, colonne 2' })).toHaveFocus();
  });

  it('tells screen readers about the way out when they enter the grid', () => {
    open();
    expect(screen.getByRole('group', { name: 'Grille' })).toHaveAccessibleDescription('Tab ou Entrée : mot suivant. Échap : sortir de la grille.');
  });
});
