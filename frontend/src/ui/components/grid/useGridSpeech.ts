import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { Position } from '@/domain';
import { useAnnouncer } from '@/ui/components/a11y/Announcer';
import { t } from '@/ui/i18n';
import type { Clue } from './useGridNavigation';

// Long enough for a run of letters, or of words passed over, to be heard as its last one only.
const PAUSE_MS = 500;
const DIALOG = '[role="dialog"], [role="alertdialog"]';

const inDialog = () => !!document.activeElement?.closest(DIALOG);
const same = (a: Position, b: Position) => a.row === b.row && a.col === b.col;

type LetterAt = (row: number, col: number) => string;
const lettersOf = (clue: Clue, letterAt: LetterAt) => clue.cells.map(({ position }) => letterAt(position.row, position.col));

function wordSaid(clue: Clue, letterAt: LetterAt, turned: boolean): string {
  const letters = lettersOf(clue, letterAt);
  return [
    clue.clue.text,
    ...(turned ? [t(clue.direction === 'across' ? 'grid.sr.across' : 'grid.sr.down')] : []),
    t('grid.sr.length', { length: letters.length }),
  ].join(', ') + (letters.some(Boolean) ? t('grid.sr.letters', { letters: letters.map((letter) => letter || t('grid.sr.emptyCell')).join(', ') }) : '');
}

/** What the grid says to a player who does not see it (ADR-0050): one message at a time, the last one, after a pause. */
export function useGridSpeech(clue: Clue | null, letterAt: LetterAt, foundWords: { readonly isFound: (word: Clue) => boolean; readonly saidElsewhere: boolean }) {
  const { say } = useAnnouncer();
  const pending = useRef<{ readonly timer: number; readonly letterAt?: Position }>(undefined);
  const now = useRef({ clue, letterAt, ...foundWords });
  now.current = { clue, letterAt, ...foundWords };
  const heard = useRef<Clue['direction'] | null>(null);
  // Said to be full, with nothing said since: it may still turn out to be found.
  const full = useRef<Clue | null>(null);

  const sayAfterPause = useCallback((text: () => string | null, letterAt?: Position) => {
    window.clearTimeout(pending.current?.timer);
    full.current = null;
    const timer = window.setTimeout(() => {
      pending.current = undefined;
      const said = text();
      if (said) say(said);
    }, PAUSE_MS);
    pending.current = { timer, letterAt };
  }, [say]);
  useEffect(() => () => window.clearTimeout(pending.current?.timer), []);

  const word = useCallback(() => sayAfterPause(() => {
    const { clue: inHand, letterAt: letters } = now.current;
    if (!inHand) return null;
    const turned = inHand.direction !== heard.current;
    heard.current = inHand.direction;
    return wordSaid(inHand, letters, turned);
  }), [sayAfterPause]);
  // By its place, not by its object: a grid received again is the same grid.
  const { row, col } = clue?.definition.position ?? {};
  const arrow = clue?.clue.arrow;
  useEffect(() => {
    if (arrow) word();
  }, [row, col, arrow, word]);

  useEffect(() => {
    if (!full.current || foundWords.saidElsewhere || !foundWords.isFound(full.current) || inDialog()) return;
    full.current = null;
    say(t('grid.sr.found'));
  });

  // A full word is not said to be right, unless the game shows it.
  const letter = useCallback((written: string, at: Position, inWord: Clue | undefined) => {
    const index = inWord?.cells.findIndex(({ position }) => same(position, at)) ?? -1;
    if (!inWord || index < 0) return;
    sayAfterPause(() => {
      const isFound = now.current.isFound(inWord);
      // The last letter of the grid opens a dialog, which has the word.
      if ((isFound && now.current.saidElsewhere) || inDialog()) return null;
      const place = t('grid.sr.letter', { letter: written || t('grid.sr.erased'), place: index + 1, length: inWord.cells.length });
      if (isFound) return t('grid.sr.wordFound', { place });
      if (!written || !lettersOf(inWord, now.current.letterAt).every(Boolean)) return place;
      full.current = inWord;
      return t('grid.sr.wordFull', { place });
    }, at);
  }, [sayAfterPause]);

  const wrong = useCallback((cells: ReadonlyArray<Position>) => {
    const at = pending.current?.letterAt;
    if (at && cells.some((cell) => same(cell, at))) window.clearTimeout(pending.current?.timer);
  }, []);

  return useMemo(() => ({
    /** The word in hand, again. */
    word,
    /** A letter written, or taken out when empty. */
    letter,
    /** The game has just said that the word of these cells is wrong: its last letter goes without saying. */
    wrong,
  }), [word, letter, wrong]);
}
