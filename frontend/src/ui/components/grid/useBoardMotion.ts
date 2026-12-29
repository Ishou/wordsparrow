import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react';
import { css, cx } from 'styled-system/css';
import { ms, play, playAndRemove, type Frame } from '@/ui/lib/motion';
import { posKey } from './playLayout';
import type { Clue, GridNavigation } from './useGridNavigation';

const FADE_IN: Frame[] = [{ opacity: 0 }, { opacity: 1 }];
const FADE_OUT: Frame[] = [{ opacity: 1 }, { opacity: 0 }];
const LIFT: Frame[] = [{ transform: 'none' }, { transform: 'translateY(-6px)', offset: 0.45, easing: 'part' }, { transform: 'none' }];
const LEAF: Frame[] = [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'none' }];
const LEAN: Frame[] = [{ transform: 'none' }, { transform: 'rotate(-8deg) translateY(1px)', offset: 0.35 }, { transform: 'none' }];
// A wrong letter stays so until it is written again.
const WRONG_LEAN = 'rotate(-9deg) translateY(1px)';
// Under this many letters, a word unfolds at the pace of a longer one instead of dragging.
const PACE_OF = 8;

const over = css({ position: 'absolute', inset: 0, borderRadius: '8px', pointerEvents: 'none' });
// What the cell looked like before, laid over its new face and fading: the colours come in without being repainted.
const former = {
  word: css({ bg: 'ws.actionSoft', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellWordEdge)' }),
  plain: css({ bg: 'ws.cell', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellEdge)' }),
  solved: css({ bg: 'ws.cellSolved', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellSolvedEdge)' }),
  wrong: css({ bg: 'ws.cellWrong', boxShadow: 'inset 0 -2.5px 0 token(colors.ws.cellWrongEdge)' }),
  seat: css({ bg: 'var(--player-color)', boxShadow: 'inset 0 -2.5px 0 rgba(33,75,64,0.28)' }),
};
// A wrong letter keeps its ink until the pass reaches it.
const INK = 'var(--colors-ws-text)';
const ghost = css({ display: 'flex', alignItems: 'center', justifyContent: 'center', paddingBottom: '2px', fontFamily: 'wsDisplay', fontWeight: 'semibold', fontSize: '1.95em', lineHeight: 1, color: 'ws.text', zIndex: 1 });

// Over the cells and under the letters, which stay readable; as wide as the cells next to it.
const bloom = css({ position: 'absolute', width: '96px', height: '96px', marginLeft: '-48px', marginTop: '-48px', zIndex: 1, pointerEvents: 'none', '& svg': { display: 'block' } });
const FLOWER = `<svg viewBox="-20 -20 40 40">${[0, 72, 144, 216, 288].map((a) => `<circle cy="-9.4" r="9.6" fill="#EFA3BA" transform="rotate(${a})"/>`).join('')}<circle r="4.6" fill="#F2CF6E"/></svg>`;

const has = ({ cells }: Clue, key: string) => cells.some(({ position: { row, col } }) => posKey(row, col) === key);

const decoration = (className: string, text = '') => {
  const el = document.createElement('span');
  el.className = className;
  el.textContent = text;
  return el;
};

export interface BoardMotion {
  /** The player wrote this letter, or erased the one that was there. */
  readonly wrote: (row: number, col: number, letter: string | null) => void;
  /** Another player wrote in this cell. */
  readonly received: (row: number, col: number) => void;
  /** The player went to this word. */
  readonly chose: (clue: Clue, cursor: string) => void;
  /** These cells have just been confirmed; true when one letter of the player completed two words. */
  readonly found: (added: ReadonlySet<string>, validated: ReadonlySet<string>, mine: boolean) => boolean;
  /** The answer to « Vérifier », in one pass over the grid. */
  readonly checked: (right: ReadonlySet<string>, wrong: ReadonlySet<string>, wasWrong: ReadonlySet<string>) => void;
  /** The letters of a wrong word lean once. */
  readonly leaned: (cells: ReadonlyArray<{ readonly row: number; readonly column: number }>) => void;
}

/** What moves on the grid when the player writes, erases or changes word; the grid itself never waits for it. */
export function useBoardMotion(boardRef: RefObject<HTMLElement | null>, { allClues, currentClue, getEntryAt, isCellValidated }: GridNavigation, seatAt?: ReadonlyMap<string, number>): BoardMotion {
  const inputOf = useCallback(
    (row: number, col: number) => boardRef.current?.querySelector<HTMLInputElement>(`input[data-row="${row}"][data-col="${col}"]`),
    [boardRef],
  );
  // The letters of the word in hand as last shown: an erased one is no longer in its cell when we hear of it.
  const shown = useRef(new Map<string, string>());
  useLayoutEffect(() => {
    shown.current = new Map(currentClue?.cells.map(({ position: { row, col } }) => [posKey(row, col), getEntryAt(row, col)]));
  }, [currentClue, getEntryAt]);

  const lastWritten = useRef<string | null>(null);
  const writtenAt = useRef(-Infinity);

  const wrote = useCallback((row: number, col: number, letter: string | null) => {
    writtenAt.current = performance.now();
    const input = inputOf(row, col);
    if (!input) return;
    if (letter) {
      lastWritten.current = posKey(row, col);
      play(input, 'letter', [{ transform: 'scale(1.24)' }, { transform: 'none' }], { duration: 'geste' });
      return;
    }
    const erased = shown.current.get(posKey(row, col));
    if (erased) playAndRemove(input.parentElement!, decoration(cx(over, ghost), erased), [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(0.6)' }], { duration: 'geste', easing: 'part' });
  }, [inputOf]);

  const received = useCallback((row: number, col: number) => {
    play(inputOf(row, col), 'letter', FADE_IN, { duration: 'passage', easing: 'linear' });
  }, [inputOf]);

  const chose = useCallback((clue: Clue, cursor: string) => {
    const step = ms('geste') / Math.max(clue.cells.length, PACE_OF);
    clue.cells.forEach(({ position: { row, col } }, i) => {
      const key = posKey(row, col);
      const face = inputOf(row, col)?.parentElement?.querySelector('[data-cell-state]');
      if (key === cursor || !face) return;
      const look = face.querySelector('[data-cross]') ? former.wrong : !isCellValidated(row, col) ? former.plain : seatAt?.has(key) ? former.seat : former.solved;
      playAndRemove(face, decoration(cx(over, look)), FADE_OUT, { duration: 'geste', delayMs: i * step });
    });
  }, [inputOf, isCellValidated, seatAt]);

  const cellAt = useCallback((key: string) => {
    const [row, col] = key.split(',').map(Number);
    const input = inputOf(row!, col!);
    return { input, face: input?.parentElement?.querySelector<HTMLElement>('[data-cell-state]') };
  }, [inputOf]);
  // The cell takes its new face, in place at once under the one it had.
  const turn = useCallback((key: string, delayMs: number, mine = true) => {
    const { face } = cellAt(key);
    // The cell of the cursor keeps its face.
    if (!face || face.dataset.cellState === 'active') return;
    const look = currentClue && has(currentClue, key) ? former.word : former.plain;
    const duration = mine ? 'geste' : 'passage';
    playAndRemove(face, decoration(cx(over, look)), FADE_OUT, { duration, delayMs, easing: 'linear' });
    play(face.querySelector('[data-cross]'), 'cross', FADE_IN, { duration, delayMs });
    play(face.querySelector('[data-leaf]'), 'leaf', mine ? LEAF : FADE_IN, { duration: 'passage', delayMs, easing: mine ? 'arrive' : 'linear' });
  }, [cellAt, currentClue]);

  const found = useCallback((added: ReadonlySet<string>, validated: ReadonlySet<string>, mine: boolean) => {
    const keysOf = (clue: Clue) => clue.cells.map(({ position: { row, col } }) => posKey(row, col));
    const words = allClues.map(keysOf).filter((keys) => keys.length > 1);
    const done = words.filter((keys) => keys.every((k) => validated.has(k)) && keys.some((k) => added.has(k)));
    if (!mine) {
      // A colour that travels would call the eye away from what the player is writing.
      const writing = performance.now() - writtenAt.current < ms('eclosion') + ms('passage');
      for (const key of added) {
        const keys = done.find((word) => word.includes(key)) ?? [key];
        turn(key, writing ? 0 : keys.indexOf(key) * Math.min(ms('geste') / 4, ms('passage') / keys.length), false);
      }
      return false;
    }
    const from = lastWritten.current;
    const through = words.filter((keys) => from !== null && keys.includes(from));
    const written = done.filter((keys) => through.includes(keys));
    const two = written.length > 0 && through.length > 1 && through.every((keys) => keys.every((k) => validated.has(k)));
    const beat = ms('geste') / 3;
    const starts = new Map<string, number>([...added].map((key) => [key, 0]));
    for (const keys of written.length > 0 ? written : done) {
      const origin = two ? keys.indexOf(from!) : 0;
      const step = Math.min(beat, ms('passage') / keys.length);
      keys.forEach((key, i) => starts.set(key, Math.max(starts.get(key) ?? 0, Math.abs(i - origin) * step)));
    }
    starts.forEach((delayMs, key) => {
      const { input, face } = cellAt(key);
      // The two apart, for the flower to pass between them.
      for (const part of [input, face]) play(part, 'lift', LIFT, { duration: 'passage', delayMs });
      if (added.has(key)) turn(key, delayMs + beat);
    });
    if (two && allClues.some((clue) => keysOf(clue).some((k) => !validated.has(k)))) {
      const cell = cellAt(from!).input?.parentElement;
      const flower = decoration(bloom);
      flower.innerHTML = FLOWER;
      if (cell?.parentElement) {
        flower.style.left = `${cell.offsetLeft + cell.offsetWidth / 2}px`;
        flower.style.top = `${cell.offsetTop + cell.offsetHeight / 2}px`;
        play(flower.firstElementChild, 'open', [{ transform: 'scale(0) rotate(-40deg)' }, { transform: 'none' }], { duration: 'eclosion' });
        playAndRemove(cell.parentElement, flower, [{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(1.25) rotate(14deg)' }], { duration: 'passage', easing: 'part', delayMs: ms('eclosion') });
      }
    }
    return two;
  }, [allClues, cellAt, turn]);

  const checked = useCallback<BoardMotion['checked']>((right, wrong, wasWrong) => {
    const rank = (key: string) => key.split(',').reduce((sum, n) => sum + Number(n), 0);
    const first = Math.min(...[...right, ...wrong].map(rank));
    const step = ms('geste') / 4;
    for (const key of right) turn(key, (rank(key) - first) * step);
    for (const key of wrong) {
      if (wasWrong.has(key)) continue;
      const delayMs = (rank(key) - first) * step;
      turn(key, delayMs);
      const { input } = cellAt(key);
      play(input, 'letter', [{ transform: 'none' }, { transform: WRONG_LEAN }], { duration: 'passage', delayMs });
      if (input !== document.activeElement) play(input, 'ink', [{ color: INK }, { color: INK }], { duration: 'geste', delayMs });
    }
  }, [cellAt, turn]);

  const leaned = useCallback<BoardMotion['leaned']>((cells) => {
    for (const { row, column } of cells) if (!isCellValidated(row, column)) play(inputOf(row, column), 'letter', LEAN, { duration: 'eclosion' });
  }, [inputOf, isCellValidated]);

  return { wrote, received, chose, found, checked, leaned };
}
