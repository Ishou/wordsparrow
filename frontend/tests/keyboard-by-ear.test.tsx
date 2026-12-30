import { fireEvent, render, screen } from '@testing-library/react';
import { act } from 'react';
import { describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation } from '@/ui/components/grid/useGridNavigation';
import { Keyboard } from '@/ui/play/Keyboard';

const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 1, hintsAllowed: 0, hintsRemaining: 0,
  cells: [
    { kind: 'definition', position: { row: 0, col: 0 }, clues: [{ text: 'mot', arrow: 'right' }] },
    ...[1, 2, 3, 4].map((col) => ({ kind: 'letter' as const, position: { row: 0, col }, entry: '' })),
  ],
};
const cell = (col: number) => screen.getByRole<HTMLInputElement>('textbox', { name: `Ligne 1, colonne ${col + 1}` });
const letters = () => [1, 2, 3, 4].map((col) => cell(col).value || '.').join('');
const key = (name: string) => screen.getByRole('button', { name });

function Game() {
  const nav = useGridNavigation(PUZZLE);
  return <><PuzzleBoard puzzle={PUZZLE} nav={nav} validatedPositions={new Set()} entryAt={new Map()} /><Keyboard onLetter={nav.enterLetter} onBackspace={nav.eraseLetter} /></>;
}
function open() {
  render(<Game />);
  act(() => cell(1).focus());
}

describe('the keyboard on the screen', () => {
  it('writes on from a screen reader, which stays on the key', () => {
    open();
    for (const name of ['G', 'E', 'E']) {
      fireEvent.click(key(name));
      expect(key(name)).toHaveFocus();
    }
    expect(letters()).toBe('GEE.');
    fireEvent.click(key('Effacer'));
    expect(key('Effacer')).toHaveFocus();
    expect(letters()).toBe('GE..');
  });

  it('leaves the cursor in the grid for a finger, a mouse or a keyboard', () => {
    open();
    fireEvent.pointerDown(key('G'), { button: 0 });
    fireEvent.pointerUp(key('G'));
    fireEvent.click(key('G'));
    expect(cell(2)).toHaveFocus();
    act(() => key('E').focus());
    fireEvent.keyDown(key('E'), { key: 'Enter' });
    expect(cell(3)).toHaveFocus();
    expect(letters()).toBe('GE..');
  });
});
