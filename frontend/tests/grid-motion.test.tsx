import { act, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { forgetAnimations, recordAnimations, type Played } from './fixtures/animations';

const PUZZLE: Puzzle = {
  id: 't', title: 't', language: 'fr', width: 5, height: 2, hintsAllowed: 0, hintsRemaining: 0,
  cells: [0, 1].flatMap((row) => [
    { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
    ...[1, 2, 3, 4].map((col) => ({ kind: 'letter' as const, position: { row, col }, entry: '' })),
  ]),
};
const LOCKED: ReadonlySet<string> = new Set(['1,2']);

const remote: { write?: GridNavigation['applyRemoteCellUpdate'] } = {};
function Game() {
  const board = useRef<PuzzleBoardHandle>(null);
  const nav = useGridNavigation(PUZZLE, {
    onCellChange: (row, col, letter) => board.current?.wrote(row, col, letter),
    isCellValidated: (row, col) => LOCKED.has(`${row},${col}`),
  });
  remote.write = nav.applyRemoteCellUpdate;
  return <PuzzleBoard ref={board} puzzle={PUZZLE} nav={nav} validatedPositions={LOCKED} entryAt={new Map()} />;
}

const input = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const press = (row: number, col: number) => fireEvent.click(input(row, col).parentElement!);
const type = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
const placeOf = ({ element }: Played) => {
  const { row, col } = (element.closest('[data-row]') as HTMLElement).dataset;
  return `${row},${col}`;
};

function open(options?: { reduced: boolean }): Played[] {
  const played = recordAnimations(options);
  render(<AnnouncerProvider><Game /></AnnouncerProvider>);
  press(0, 1);
  played.length = 0;
  return played;
}

afterEach(forgetAnimations);

describe('the grid answers the player', () => {
  it('settles the letter just written, and nothing else', () => {
    const played = open();
    type('a');
    expect(played.map(placeOf)).toEqual(['0,1']);
    expect(played[0]!.element).toBe(input(0, 1));
    expect(played[0]!.options.duration).toBe(120);
  });

  it('shows the erased letter leaving, then removes it', async () => {
    const played = open();
    type('a');
    type('Backspace');
    const gone = played.at(-1)!;
    expect([gone.element.textContent, placeOf(gone), gone.element.getAttribute('aria-hidden')]).toEqual(['A', '0,1', 'true']);
    expect(input(0, 1).value).toBe('');
    await act(async () => gone.finish());
    expect(gone.element.isConnected).toBe(false);
  });

  it('unfolds the word in hand in reading order, but not the cell of the cursor', () => {
    const played = open();
    press(1, 1);
    expect(played.map(placeOf)).toEqual(['1,2', '1,3', '1,4']);
    const delays = played.map(({ options }) => options.delay as number);
    expect([...delays].sort((a, b) => a - b)).toEqual(delays);
    expect(delays.at(-1)).toBeLessThan(120);
  });

  it('does not move a cell for a letter written by someone else', () => {
    const played = open();
    act(() => remote.write!(0, 3, 'X'));
    expect(input(0, 3).value).toBe('X');
    expect(played).toEqual([]);
  });

  it('moves nothing with reduced motion', () => {
    const played = open({ reduced: true });
    type('a');
    type('Backspace');
    press(1, 1);
    expect(played).toEqual([]);
  });
});
