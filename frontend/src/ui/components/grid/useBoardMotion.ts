import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { css, cx } from 'styled-system/css';
import { ms, play, playAndRemove } from '@/ui/lib/motion';
import { posKey } from './playLayout';
import type { Clue, GridNavigation } from './useGridNavigation';

const FADE_OUT: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
// Under this many letters, a word unfolds at the pace of a longer one instead of dragging.
const PACE_OF = 8;

const over = css({ position: 'absolute', inset: 0, borderRadius: '8px', pointerEvents: 'none' });
// What the cell looked like before, laid over its new face and fading: the colours come in without being repainted.
const former = {
  plain: css({ bg: 'ws.cell', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellEdge)' }),
  solved: css({ bg: 'ws.cellSolved', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellSolvedEdge)' }),
  seat: css({ bg: 'var(--player-color)', boxShadow: 'inset 0 -2.5px 0 rgba(33,75,64,0.28)' }),
};
const ghost = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: '2px', fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '1.95em', lineHeight: 1, color: 'ws.text', zIndex: 1 });

const decoration = (className: string, text = '') => {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
};

export interface BoardMotion {
  /** The player wrote this letter, or erased the one that was there. */
  readonly wrote: (row: number, col: number, letter: string | null) => void;
  /** The player went to this word. */
  readonly chose: (clue: Clue, cursor: string) => void;
}

/** What moves on the grid when the player writes, erases or changes word; the grid itself never waits for it. */
export function useBoardMotion(boardRef: RefObject<HTMLElement | null>, { currentClue, getEntryAt, isCellValidated }: GridNavigation, seatAt?: ReadonlyMap<string, number>): BoardMotion {
  const inputOf = useCallback(
    (row: number, col: number) => boardRef.current?.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`),
    [boardRef],
  );
  // The letters of the word in hand as last shown: an erased one is no longer in its cell when we hear of it.
  const shown = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    shown.current = new Map(currentClue?.cells.map(({ position: { row, col } }) => [posKey(row, col), getEntryAt(row, col)]));
  }, [currentClue, getEntryAt]);

  const wrote = useCallback((row: number, col: number, letter: string | null) => {
    const input = inputOf(row, col);
    if (!input) return;
    if (letter) {
      play(input, 'letter', [{ transform: 'scale(1.24)' }, { transform: 'none' }], { duration: 'geste' });
      return;
    }
    const erased = shown.current.get(posKey(row, col));
    if (erased) playAndRemove(input.parentElement!, decoration(cx(over, ghost), erased), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.6)' }], { duration: 'geste', easing: 'part' });
  }, [inputOf]);

  const chose = useCallback((clue: Clue, cursor: string) => {
    const step = ms('geste') / Math.max(clue.cells.length, PACE_OF);
    clue.cells.forEach(({ position: { row, col } }, i) => {
      const key = posKey(row, col);
      const face = inputOf(row, col)?.parentElement?.querySelector('[data-cell-state]');
      if (key === cursor || !face) return;
      const look = !isCellValidated(row, col) ? former.plain : seatAt?.has(key) ? former.seat : former.solved;
      playAndRemove(face, decoration(cx(over, look)), FADE_OUT, { duration: 'geste', delayMs: i * step });
    });
  }, [inputOf, isCellValidated, seatAt]);

  return { wrote, chose };
}
