import { render, fireEvent } from '@testing-library/react';
import { describe, it, expect } from 'vitest';
import { apiPuzzleToDomain } from '@/infrastructure/api/grid/mapper';
import realDaily from './fixtures/daily-real-sandwich.json';
import { GridBoard, click, currentClue, inputAt, inWord } from './fixtures/gridBoard';

// Real prod daily whose top row is the reported `.X.X.` pattern: right-down def cells alternating with letters, so every row-0 letter is down-only.
const PUZZLE = apiPuzzleToDomain(realDaily as never);


describe('real daily — .X.X. top row (down-only cells)', () => {
  it('clicking a top-row down-only cell highlights its down word', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} />);
    click(inputAt(container, 0, 1)!);
    expect(inWord(container, 1, 1)).toBe(true);
    expect(currentClue(container)).toBe('Habillera, familièrement');
  });

  it('ArrowRight from one top-row cell to the next keeps the down word focused', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} />);
    click(inputAt(container, 0, 1)!);
    fireEvent.keyDown(inputAt(container, 0, 1)!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(inputAt(container, 0, 3));
    expect(inWord(container, 1, 3)).toBe(true);
    expect(currentClue(container)).toBe('Reçus jadis');
  });

  // The reported break: horizontal focus on across (5,0..5,4), ArrowRight over def (5,5) onto down-only (5,6) [down word (1,6)..(6,6), def (0,6)].
  it('ArrowRight from a horizontal word onto a down-only cell focuses the down word', () => {
    const { container } = render(<GridBoard puzzle={PUZZLE} />);
    // Click (5,4) in the across word — default direction 'across' gives horizontal focus (confirmed via the across highlight below).
    click(inputAt(container, 5, 4)!);
    expect(inWord(container, 5, 3)).toBe(true);
    expect(currentClue(container)).toBe('Montée de la mer');
    // First onto the def at (5,5), then past it onto the down-only cell (5,6).
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    expect(document.activeElement).toBe(inputAt(container, 5, 6));
    // The down word must light up; the across word must not.
    expect(inWord(container, 6, 6)).toBe(true);
    expect(currentClue(container)).toBe('Rouleau de tabac à fumer');
  });
});
