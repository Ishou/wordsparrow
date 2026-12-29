import { useLayoutEffect, useRef, type RefObject } from 'react';

// Reads the live <input> for a letter cell — values live in the DOM (ADR-0002 §4), not React state.
export function inputAt(row: number, col: number): HTMLInputElement | null {
  return document.querySelector<HTMLInputElement>(`input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`);
}

/** Puts back the letter the server knows in a cell that locks while the player is writing over it. */
export function useLockedLetters(
  locked: ReadonlySet<string>,
  // Letters as the server knows them, keyed `row,col`.
  known: RefObject<ReadonlyMap<string, string>>,
  write: (row: number, col: number, letter: string) => void,
): void {
  const writeRef = useRef(write);
  writeRef.current = write;
  // Before the paint, or the wrong letter would show in its confirmed colour.
  useLayoutEffect(() => {
    for (const key of locked) {
      const letter = known.current.get(key);
      const [row, col] = key.split(',').map(Number) as [number, number];
      if (letter && inputAt(row, col)?.value !== letter) writeRef.current(row, col, letter);
    }
  }, [locked, known]);
}
