import { useLayoutEffect, useRef, useState } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Cell, Puzzle } from '@/domain';
import { AnnouncerProvider } from '@/ui/components/a11y/Announcer';
import { PuzzleBoard, type PuzzleBoardHandle } from '@/ui/components/grid/PuzzleBoard';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

// Twelve words of eleven letters, one per row: far more than the frame shows at once.
const cells: Cell[] = Array.from({ length: 12 }, (_, row) => [
  { kind: 'definition' as const, position: { row, col: 0 }, clues: [{ text: `Mot ${row}`, arrow: 'right' as const }] as const },
  ...Array.from({ length: 11 }, (__, i) => ({ kind: 'letter' as const, position: { row, col: i + 1 }, entry: '' })),
]).flat();
const PUZZLE: Puzzle = { id: 't', title: 't', language: 'fr', width: 12, height: 12, hintsAllowed: 0, hintsRemaining: 0, cells };
const ROW_0 = Array.from({ length: 11 }, (_, i) => `0,${i + 1}`);

interface Controls {
  readonly confirm: (cells: ReadonlyArray<string>) => void;
  readonly nav: GridNavigation;
  readonly find: (cells: ReadonlyArray<string>, seat: number) => void;
  readonly whole: () => void;
}
const game = { current: null as Controls | null };

function Game() {
  const board = useRef<PuzzleBoardHandle>(null);
  const [seatAt, setSeatAt] = useState<ReadonlyMap<string, number>>(() => new Map());
  const [confirmed, setConfirmed] = useState<ReadonlySet<string>>(() => new Set());
  const nav = useGridNavigation(PUZZLE, { onCellChange: (row, col, letter) => board.current?.wrote(row, col, letter) });
  useLayoutEffect(() => {
    game.current = {
      nav,
      find: (found, seat) => setSeatAt(new Map(found.map((cell) => [cell, seat]))),
      confirm: (own) => {
        setConfirmed(new Set(own));
        nav.goTo({ row: 11, col: 11 }, 'across');
      },
      whole: () => board.current?.toggleZoom(),
    };
  });
  return <PuzzleBoard ref={board} puzzle={PUZZLE} nav={nav} validatedPositions={new Set([...seatAt.keys(), ...confirmed])} seatAt={seatAt} ownSeat={0} entryAt={new Map()} clueKey="0:0:right" />;
}

const input = (row: number, col: number) => document.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`)!;
const stage = () => [...document.querySelectorAll('div')].find((el) => el.style.transform.includes('scale('))!;
const place = () => stage().style.transform;
const press = (row: number, col: number) => fireEvent.click(input(row, col).parentElement!, { clientX: 200, clientY: 150 });
const drag = () => {
  fireEvent.pointerDown(stage(), { pointerId: 1, clientX: 200, clientY: 200 });
  fireEvent.pointerMove(stage(), { pointerId: 1, clientX: 180, clientY: -200 });
  fireEvent.pointerUp(stage(), { pointerId: 1, clientX: 180, clientY: -200 });
};

beforeEach(() => {
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(390);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(330);
  render(<AnnouncerProvider><Game /></AnnouncerProvider>);
});
afterEach(() => vi.restoreAllMocks());

describe('the view of a player', () => {
  describe('after a word of theirs is confirmed', () => {
    beforeEach(() => {
      recordAnimations();
      vi.useFakeTimers();
      act(() => game.current!.nav.goTo({ row: 0, col: 11 }, 'across'));
    });
    afterEach(() => {
      vi.useRealTimers();
      forgetAnimations();
    });

    it('stays on it for a moment, then goes to the next one', () => {
      const atWord = place();
      act(() => game.current!.confirm(ROW_0));
      expect(place()).toBe(atWord);
      act(() => { vi.advanceTimersByTime(420); });
      expect(place()).not.toBe(atWord);
    });

    it('leaves at once when they write', () => {
      const atWord = place();
      act(() => game.current!.confirm(ROW_0));
      act(() => game.current!.nav.enterLetter('E'));
      expect(place()).not.toBe(atWord);
    });

    it('stays where they drag it meanwhile', () => {
      act(() => game.current!.confirm(ROW_0));
      drag();
      const dragged = place();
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

  it('does not move for a word found by another player, even when the cursor leaves it', async () => {
    press(0, 1);
    await new Promise((later) => setTimeout(later));
    act(() => game.current!.find(ROW_0, 3));
    const before = place();
    act(() => game.current!.nav.goTo({ row: 9, col: 1 }, 'across'));
    expect(place()).toBe(before);
    act(() => game.current!.nav.enterLetter('A'));
    expect(place()).not.toBe(before);
  });

  it('goes to the word they choose themselves after another player found theirs', () => {
    press(0, 1);
    act(() => game.current!.find(ROW_0, 3));
    const before = place();
    fireEvent.keyDown(input(0, 1), { key: 'Tab', shiftKey: true });
    expect(input(11, 1)).toHaveFocus();
    expect(place()).not.toBe(before);
  });

  it('goes with the cursor to the next word after their own find', () => {
    press(0, 1);
    act(() => game.current!.find(ROW_0, 0));
    const before = place();
    act(() => game.current!.nav.goTo({ row: 9, col: 1 }, 'across'));
    expect(place()).not.toBe(before);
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
