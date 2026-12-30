import { useEffect, useRef, useState } from 'react';
import type { Position } from '@/domain';
import { openingClue, type OrderedClue } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import type { GridNavigation } from '@/ui/components/grid/useGridNavigation';

type Nav = Pick<GridNavigation, 'currentClue' | 'localCursor' | 'getEntryAt' | 'isCellValidated' | 'goTo' | 'cycleClue'>;

/** The cell to write next in this word: the first empty one, or the first open one once the word is full. */
export function nextCell(nav: Pick<Nav, 'getEntryAt' | 'isCellValidated'>, cells: ReadonlyArray<Position>): Position | undefined {
  const open = cells.filter((p) => !nav.isCellValidated(p.row, p.col));
  return open.find((p) => nav.getEntryAt(p.row, p.col) === '') ?? open[0];
}

interface Arrival {
  readonly entryAt: ReadonlyMap<string, string>;
  readonly validatedPositions: ReadonlySet<string>;
  readonly lastWritten?: Position;
  /** Where the player left this same grid, a moment ago. */
  readonly resumeAt?: GridNavigation['localCursor'];
}

/** The clue on show: the one in hand, or the last one that was; the grid opens with its next cell in hand. */
export function useClueOnShow(nav: Nav, clues: ReadonlyArray<OrderedClue>, { entryAt, validatedPositions, lastWritten, resumeAt }: Arrival) {
  const { currentClue } = nav;
  const inHand = currentClue ? clues.findIndex(({ key }) => key === `${currentClue.definition.position.row}:${currentClue.definition.position.col}:${currentClue.clue.arrow}`) : -1;
  const [last, setLast] = useState(() => {
    const isLocked = ({ row, col }: Position) => validatedPositions.has(posKey(row, col));
    return openingClue(clues, (cell) => isLocked(cell) || !!entryAt.get(posKey(cell.row, cell.col)), lastWritten, isLocked);
  });
  useEffect(() => {
    if (inHand >= 0) setLast(inHand);
  }, [inHand]);
  const shown = inHand >= 0 ? inHand : last;
  const clue = clues[shown];

  // Once: whatever arrives later, the cursor belongs to the player.
  const arrived = useRef(false);
  useEffect(() => {
    if (arrived.current) return;
    arrived.current = true;
    if (resumeAt) return nav.goTo(resumeAt.position, resumeAt.direction);
    const cell = clue && nextCell(nav, clue.cells);
    if (cell) nav.goTo(cell, clue.across ? 'across' : 'down');
  }, [nav, clue, resumeAt]);

  const stepClue = (dir: 1 | -1) => {
    if (nav.localCursor) return nav.cycleClue(dir);
    // A finished grid opens with no cell in hand.
    const next = clues[(shown + dir + clues.length) % clues.length];
    if (next) nav.goTo(nextCell(nav, next.cells) ?? next.cells[0]!, next.across ? 'across' : 'down');
  };
  return { clue, stepClue };
}
