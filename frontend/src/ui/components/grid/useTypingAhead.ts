import { useCallback, useEffect, useReducer, useRef, type FocusEvent, type FormEvent, type KeyboardEvent, type RefObject } from 'react';
import { normalizeAnswerLetter } from '@/domain';
import { posKey } from './playLayout';
import { inputAt } from './useAdvanceOnValidation';
import type { GridNavigation } from './useGridNavigation';

// The answer says whether the next letters correct this word or start another; past this delay, the word is taken as right.
const MAX_WAIT_MS = 2000;
// The keys the grid acts on; the others, Shift included, leave the letters waiting.
const COMMANDS = new Set(['Backspace', 'Delete', 'Tab', 'Enter', 'Escape', ' ', 'Spacebar', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']);

export type NoteRefused = (positions: ReadonlyArray<{ row: number; column: number }>) => void;

interface Options {
  // Whether the server answers for each completed word; otherwise the navigation goes through untouched.
  readonly enabled: boolean;
  readonly skipFilled: () => boolean;
  // Filled with the function to call when the server refuses these cells, or cannot answer.
  readonly refusedRef: RefObject<NoteRefused>;
}

/** Holds the letters typed after a completed word until the server answers, then types them where the cursor has gone; without an answer, in the next words. */
export function useTypingAhead(nav: GridNavigation, { enabled, skipFilled, refusedRef }: Options): GridNavigation {
  const navRef = useRef(nav);
  navRef.current = nav;
  const wordRef = useRef<ReadonlyArray<{ readonly row: number; readonly col: number }> | null>(null);
  const heldRef = useRef<string[]>([]);
  const timerRef = useRef<number | undefined>(undefined);
  const [, nextTurn] = useReducer((n: number) => n + 1, 0);

  const stopWaiting = useCallback(() => {
    window.clearTimeout(timerRef.current);
    timerRef.current = undefined;
    wordRef.current = null;
    return heldRef.current.splice(0);
  }, []);
  useEffect(() => () => void stopWaiting(), [stopWaiting]);
  useEffect(() => {
    if (!enabled) stopWaiting();
  }, [enabled, stopWaiting]);

  const isConfirmed = () => wordRef.current?.every((p) => navRef.current.isCellValidated(p.row, p.col)) ?? false;
  const isHolding = () => wordRef.current !== null || heldRef.current.length > 0;

  /** Runs what writes a letter, then waits if that letter left the cursor at the end of a full word. */
  const write = (typeLetter: () => void) => {
    const { inHandNow, getEntryAt, isCellValidated } = navRef.current;
    const inHand = inHandNow();
    const cell = inHand && inputAt(inHand.position.row, inHand.position.col);
    const before = inHand && getEntryAt(inHand.position.row, inHand.position.col);
    typeLetter();
    if (!inHand || !cell || cell.value === before) return;
    const { row, col } = inHand.position;
    if (isCellValidated(row, col)) return;
    const word = inHand.clue.cells.map((c) => c.position);
    const last = word[word.length - 1]!;
    const atEnd = last.row === row && last.col === col;
    // Halfway through a full word, a player who steps on every cell goes on with this word, not with the next one.
    if (!atEnd && !(before === '' && skipFilled())) return;
    if (!word.every((p) => inputAt(p.row, p.col)?.value)) return;
    wordRef.current = word;
    window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(goAhead, MAX_WAIT_MS);
  };

  const goAhead = () => {
    if (!wordRef.current || isConfirmed()) return;
    // A dialog or a button may have the focus: moving on would take it back.
    if (!document.activeElement?.matches('input[data-cell-kind="letter"]')) {
      timerRef.current = window.setTimeout(goAhead, MAX_WAIT_MS);
      return;
    }
    const letters = stopWaiting();
    goToNextWord();
    writeOn(letters);
  };

  /** Leaves this word for the next one with an empty cell; stays when there is none, where a letter can only be a correction. */
  const goToNextWord = () => {
    const { inHandNow, allClues, getEntryAt, isCellValidated, goTo } = navRef.current;
    const inHand = inHandNow();
    if (!inHand) return;
    const at = allClues.indexOf(inHand.clue);
    for (const clue of [...allClues.slice(at + 1), ...allClues.slice(0, at)]) {
      const empty = clue.cells.find(({ position: { row, col } }) => !isCellValidated(row, col) && getEntryAt(row, col) === '');
      if (empty) return goTo(empty.position, clue.direction);
    }
  };

  const writeOn = (letters: ReadonlyArray<string>) => {
    for (const letter of letters) {
      if (wordRef.current) {
        stopWaiting();
        goToNextWord();
      }
      write(() => navRef.current.enterLetter(letter));
    }
  };

  /** Places the waiting letters at once, for a command that comes after them. */
  const giveUp = () => {
    const full = wordRef.current !== null;
    const letters = stopWaiting();
    if (full && letters.length > 0) goToNextWord();
    writeOn(letters);
    stopWaiting();
  };

  refusedRef.current = (positions) => {
    const { isCellValidated } = navRef.current;
    const word = wordRef.current;
    if (!word) return;
    const refused = new Set(positions.map((p) => posKey(p.row, p.column)));
    const open = word.filter((p) => !isCellValidated(p.row, p.col)).map((p) => posKey(p.row, p.col));
    const own = new Set(word.map((p) => posKey(p.row, p.col)));
    // With one open cell left, a refusal that reaches other cells may only concern the word that crosses it.
    const crossing = open.length === 1 && [...refused].some((k) => !own.has(k));
    if (crossing || !open.every((k) => refused.has(k))) return;
    wordRef.current = null;
    nextTurn();
  };

  // One letter per render: the cursor must have reached its next cell before the following letter.
  useEffect(() => {
    if (!isHolding()) return;
    if (isConfirmed()) {
      wordRef.current = null;
      window.clearTimeout(timerRef.current);
      timerRef.current = undefined;
    }
    const at = nav.localCursor?.position;
    if (wordRef.current || !at || nav.isCellValidated(at.row, at.col)) return;
    const letter = heldRef.current.shift();
    if (letter) write(() => nav.enterLetter(letter));
    nextTurn();
  });

  if (!enabled) return nav;

  const enterLetter = (char: string) => {
    if (isHolding()) heldRef.current.push(char);
    else write(() => nav.enterLetter(char));
  };
  const byHand = <A extends unknown[]>(action: (...args: A) => void) => (...args: A) => {
    giveUp();
    action(...args);
  };
  return {
    ...nav,
    enterLetter,
    handleFocus: (event: FocusEvent<HTMLInputElement>) => {
      const { row, col } = event.currentTarget.dataset;
      const at = nav.localCursor?.position;
      const touched = event.currentTarget;
      if (wordRef.current && !isConfirmed() && (at?.row !== Number(row) || at.col !== Number(col))) giveUp();
      // Writing the waiting letters took the focus away.
      if (document.activeElement !== touched) touched.focus();
      else nav.handleFocus(event);
    },
    eraseLetter: byHand(nav.eraseLetter),
    cycleClue: byHand(nav.cycleClue),
    goTo: byHand(nav.goTo),
    moveCursor: byHand(nav.moveCursor),
    toggleDirection: byHand(nav.toggleDirection),
    handleClick: byHand(nav.handleClick),
    handleDefinitionClick: byHand(nav.handleDefinitionClick),
    handleKeyDown: (event: KeyboardEvent<HTMLInputElement>) => {
      const typed = event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey && normalizeAnswerLetter(event.key);
      if (typed && isHolding()) {
        event.preventDefault();
        heldRef.current.push(event.key);
      } else if (typed) write(() => nav.handleKeyDown(event));
      else {
        if (COMMANDS.has(event.key)) giveUp();
        nav.handleKeyDown(event);
      }
    },
    handleInput: (event: FormEvent<HTMLInputElement>) => {
      const { data, inputType } = event.nativeEvent as InputEvent;
      const cell = event.currentTarget;
      const typed = inputType === 'insertText' && data && normalizeAnswerLetter(data);
      if (typed && isHolding()) {
        cell.value = nav.getEntryAt(Number(cell.dataset.row), Number(cell.dataset.col));
        heldRef.current.push(data);
      } else if (typed) write(() => nav.handleInput(event));
      else if (heldRef.current.length > 0 && inputType.startsWith('delete')) {
        // The browser has erased this cell, but the last letter typed is among those that wait.
        cell.value = nav.getEntryAt(Number(cell.dataset.row), Number(cell.dataset.col));
        giveUp();
        nav.eraseLetter();
      } else {
        // The browser has already changed the cell: the held letters must not hide it from the grid.
        const { value } = cell;
        giveUp();
        cell.value = value;
        nav.handleInput(event);
      }
    },
  };
}
