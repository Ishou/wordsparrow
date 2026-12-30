import { fireEvent } from '@testing-library/react';
import type { Puzzle } from '@/domain';
import { PuzzleBoard } from '@/ui/components/grid/PuzzleBoard';
import { posKey } from '@/ui/components/grid/playLayout';
import { useGridNavigation, type GridNavigation, type UseGridNavigationOptions } from '@/ui/components/grid/useGridNavigation';

const NOTHING_FOUND: ReadonlySet<string> = new Set();

interface GridBoardProps extends UseGridNavigationOptions {
  readonly puzzle: Puzzle;
  readonly validatedPositions?: ReadonlySet<string>;
  /** Receives the navigation, as a screen holds it. */
  readonly hold?: { nav?: GridNavigation };
}

/** The grid of the game with its keyboard, and no screen around it. */
export function GridBoard({ puzzle, validatedPositions = NOTHING_FOUND, hold, ...options }: GridBoardProps) {
  const nav = useGridNavigation(puzzle, { isCellValidated: (row, col) => validatedPositions.has(posKey(row, col)), ...options });
  if (hold) hold.nav = nav;
  return <PuzzleBoard puzzle={puzzle} nav={nav} validatedPositions={validatedPositions} entryAt={new Map()} />;
}

export const inputAt = (root: HTMLElement, row: number, col: number) =>
  root.querySelector<HTMLInputElement>(`[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`);
export const wrapAt = (root: HTMLElement, row: number, col: number) => inputAt(root, row, col)?.parentElement ?? null;
export const stateAt = (root: HTMLElement, row: number, col: number) =>
  wrapAt(root, row, col)?.querySelector<HTMLElement>('[data-cell-state]')?.dataset.cellState;
/** Lit as a cell of the word in hand, the cell under the cursor apart. */
export const inWord = (root: HTMLElement, row: number, col: number) =>
  stateAt(root, row, col) === 'activeWord';
export const currentClue = (root: HTMLElement) => root.querySelector('[data-current]')?.textContent;

// A browser moves the focus before the click event; jsdom does not.
export const click = (el: HTMLElement) => { el.focus(); fireEvent.click(el); };
export const typeChar = (el: HTMLInputElement, ch: string) => fireEvent.keyDown(el, { key: ch });
