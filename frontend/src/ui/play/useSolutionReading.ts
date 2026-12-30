import { useEffect, useMemo, useRef } from 'react';
import type { GridSolution } from '@/application';
import type { Puzzle } from '@/domain';
import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import { useGridNavigation, type GridNavigation } from '@/ui/components/grid/useGridNavigation';

/** Moves around the solution with a cursor of its own; it has no way to write, neither there nor in the player's grid. */
export function useSolutionReading({ puzzle, shown, own, revealed, clues, clueOfOwn }: {
  readonly puzzle: Puzzle;
  readonly shown: GridSolution | null;
  readonly own: GridNavigation;
  /** Letters of the solution already in the player's grid. */
  readonly revealed: ReadonlySet<string>;
  readonly clues: ReadonlyArray<OrderedClue>;
  readonly clueOfOwn: OrderedClue | undefined;
}) {
  const nav = useGridNavigation(puzzle, { isInputLocked: () => true, getZoomScale: () => 2 });
  const letterAt = useMemo(() => new Map(shown?.cells.map(({ row, column, letter }) => [posKey(row, column), letter])), [shown]);
  const { getEntryAt } = own;
  // The player's right letters stay theirs; the empty and the wrong cells take the letter of the solution.
  const given = useMemo(() => new Set(shown?.cells.filter(({ row, column, letter }) => getEntryAt(row, column) !== letter || revealed.has(posKey(row, column))).map(({ row, column }) => posKey(row, column))), [shown, revealed, getEntryAt]);

  const live = useRef({ nav, own, clueOfOwn });
  live.current = { nav, own, clueOfOwn };
  const wasShown = useRef(false);
  // The cursor stays on the same word from one grid to the other.
  useEffect(() => {
    const { nav: reading, own: mine, clueOfOwn: clue } = live.current;
    if (shown) {
      for (const { row, column, letter } of shown.cells) reading.applyRemoteCellUpdate(row, column, letter);
      const at = mine.localCursor ?? (clue && { position: clue.cells[0]!, direction: clue.across ? 'across' as const : 'down' as const });
      if (at) reading.goTo(at.position, at.direction);
    } else if (wasShown.current && reading.localCursor) {
      mine.goTo(reading.localCursor.position, reading.localCursor.direction);
    }
    wasShown.current = shown !== null;
  }, [shown]);

  const { currentClue } = nav;
  const inHand = currentClue && clues.find(({ key }) => key === `${currentClue.definition.position.row}:${currentClue.definition.position.col}:${currentClue.clue.arrow}`);
  return { nav, letterAt, given, clue: inHand ?? clueOfOwn };
}
