import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useAdvanceOnValidation } from '@/ui/components/grid/useAdvanceOnValidation';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

// Twelve words of eleven letters, one per row: far more than the frame shows at once.
const cells: Cell[] = Array.from({ length: 12 }, (_, row) => [
  { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
  ...Array.from({ length: 11 }, (__, i) => ({ kind: 'letter' as const, position: { row, col: i + 1 }, entry: '' })),
]).flat();
const PUZZLE: Puzzle = { id: 't', title: 't', language: 'fr', width: 12, height: 12, hintsAllowed: 0, hintsRemaining: 0, cells };
const word = (row: number) => Array.from({ length: 11 }, (_, i) => `${row},${i + 1}`);
const ME = 0;
const OTHER = 3;

interface Controls {
  readonly nav: GridNavigation;
  readonly find: (cells: ReadonlyArray<string>, seat: number) => void;
  readonly whole: () => void;
}
const game = { current: null as Controls | null };

function Game() {
  const board = useRef<PuzzleBoardHandle>(null);
  const [seatAt, setSeatAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const validated = useMemo(() => new Set(seatAt.keys()), [seatAt]);
  const ownLocks = useMemo(() => new Set([...seatAt].filter(([, seat]) => seat === ME).map(([cell]) => cell)), [seatAt]);
  const nav = useGridNavigation(PUZZLE, { onCellChange: (row, col, letter) => board.current?.wrote(row, col, letter), isCellValidated: (row, col) => validated.has(`${row},${col}`) });
  const advance = useAdvanceOnValidation({ puzzle: PUZZLE, nav, validatedPositions: validated, currentClue: nav.currentClue, completed: false, ownLocks });
  useLayoutEffect(() => {
    game.current = {
      nav,
      find: (found, seat) => setSeatAt((before) => new Map([...before, ...found.map((cell) => [cell, seat] as const)])),
      whole: () => board.current?.toggleZoom(),
    };
  });
  return <PuzzleBoard ref={board} puzzle={PUZZLE} nav={nav} validatedPositions={validated} seatAt={seatAt} ownLocks={ownLocks} movedByOther={advance.movedByOther} onBeatComplete={advance.onBeatComplete} entryAt={new Map()} clueKey="0:0:right" />;
}

const input = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const stage = () => [...document.querySelectorAll('div')].find((el) => el.style.transform.includes('scale('))!;
const place = () => stage().style.transform;
const press = (row: number, col: number) => fireEvent.click(input(row, col).parentElement!, { clientX: 200, clientY: 150 });
/** Locks these cells, then lets the beat and the cursor's walk to the next word end. */
const find = async (cells: ReadonlyArray<string>, seat: number) => {
  act(() => game.current!.find(cells, seat));
  await act(() => new Promise((ended) => setTimeout(ended)));
};
const drag = (by = -400) => {
  const cell = input(0, 11).parentElement!;
  fireEvent.pointerDown(cell, { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(cell, { pointerId: 1, clientX: 180, clientY: 200 + by });
  fireEvent.pointerUp(cell, { pointerId: 1, clientX: 180, clientY: 200 + by });
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(330);
  // Still motion ends the beat at once.
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('reduce'), addEventListener: () => {}, removeEventListener: () => {} }));
  render(<AnnouncerProvider><Game /></AnnouncerProvider>);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('the view of a player', () => {
  const SOLVED = [1, 2, 3, 4, 5, 6, 7, 8].flatMap(word);

  describe('after a word of theirs is confirmed', () => {
    // The next word, below the solved ones, is far out of sight.
    beforeEach(async () => {
      recordAnimations();
      await find(SOLVED, ME);
      vi.useFakeTimers();
      press(0, 11);
      act(() => { vi.advanceTimersByTime(1000); });
    });
    afterEach(() => {
      vi.useRealTimers();
      forgetAnimations();
    });

    it('stays on it for a moment, then goes to the next one', () => {
      const atWord = place();
      act(() => game.current!.find(word(0), ME));
      expect(input(9, 1)).toHaveFocus();
      expect(place()).toBe(atWord);
      act(() => { vi.advanceTimersByTime(420); });
      expect(place()).not.toBe(atWord);
    });

    it('leaves at once when they write', () => {
      const atWord = place();
      act(() => game.current!.find(word(0), ME));
      act(() => game.current!.nav.enterLetter('E'));
      expect(place()).not.toBe(atWord);
    });

    it('stays where they drag it meanwhile', () => {
      const atWord = place();
      act(() => game.current!.find(word(0), ME));
      drag(-120);
      const dragged = place();
      expect(dragged).not.toBe(atWord);
      act(() => { vi.advanceTimersByTime(420); });
      expect(place()).toBe(dragged);
    });
  });

  it('follows their word, but not at every letter', () => {
    press(0, 1);
    const places = [place()];
    for (const letter of 'RECHAUFFAGE') {
      act(() => game.current!.nav.enterLetter(letter));
      if (place() !== places[places.length - 1]) places.push(place());
    }
    expect(places).toHaveLength(3);
  });

  it('stays where they dragged it until they write, the last letter of a word included', () => {
    act(() => game.current!.nav.goTo({ row: 0, col: 11 }, 'across'));
    const atWord = place();
    drag();
    const dragged = place();
    expect(dragged).not.toBe(atWord);
    act(() => game.current!.nav.applyRemoteCellUpdate(4, 4, 'X'));
    expect(place()).toBe(dragged);
    act(() => game.current!.nav.enterLetter('E'));
    expect(place()).not.toBe(dragged);
  });

  it('stays for a word found by another player, however many solved words the cursor passes', async () => {
    await find(SOLVED, OTHER);
    press(0, 1);
    const before = place();
    await find(word(0), OTHER);
    expect(input(9, 1)).toHaveFocus();
    expect(place()).toBe(before);
    act(() => game.current!.nav.enterLetter('A'));
    expect(place()).not.toBe(before);
  });

  it('stays when another player ends a word whose cell in hand was theirs', async () => {
    press(0, 1);
    await find([...SOLVED, '0,1'], ME);
    const before = place();
    await find(word(0).slice(1), OTHER);
    expect(input(9, 1)).toHaveFocus();
    expect(place()).toBe(before);
  });

  it('goes to the word they choose themselves right after', async () => {
    await find(SOLVED, OTHER);
    press(0, 1);
    await find(word(0), OTHER);
    const before = place();
    act(() => game.current!.nav.cycleClue(1));
    expect(input(10, 1)).toHaveFocus();
    expect(place()).not.toBe(before);
  });

  it('goes with the cursor after their own find, even of a word another player had begun', async () => {
    press(0, 1);
    await find([...SOLVED, '0,1'], OTHER);
    const before = place();
    await find(word(0).slice(1), ME);
    expect(input(9, 1)).toHaveFocus();
    expect(place()).not.toBe(before);
  });

  it('comes back to the word when they tap a letter on a cell found by another player', async () => {
    press(0, 1);
    act(() => game.current!.nav.applyRemoteCellUpdate(0, 1, 'A'));
    await find(['0,1'], OTHER);
    drag();
    const dragged = place();
    act(() => game.current!.nav.enterLetter('A'));
    expect(input(0, 2)).toHaveFocus();
    expect(place()).not.toBe(dragged);
  });

  it('comes close again when they press a cell of the whole view, the one in hand included', () => {
    press(5, 5);
    for (const [row, col] of [[5, 5], [8, 3]] as const) {
      act(() => game.current!.whole());
      expect(document.querySelector('[data-lines]')).toBeNull();
      expect(document.querySelector('[data-defcell]')).toHaveTextContent(/\w/);
      press(row, col);
      expect(place()).toContain('scale(1)');
      expect(document.querySelector('[data-lines]')).not.toBeNull();
      expect(input(row, col)).toHaveFocus();
    }
  });
});
