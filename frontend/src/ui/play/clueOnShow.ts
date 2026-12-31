import { useEffect, useRef, useState } from 'react';
import type { Position } from '@/domain';
import { nextClueToFill, openingClue, type OrderedClue } from '@/ui/components/grid/orderClues';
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
  /** Where the player left this same grid: `nav` starts there. */
  readonly resumeAt?: GridNavigation['localCursor'];
  /** The player's letters may come after the grid: the cursor then follows them, unless it has moved or written. */
  readonly lettersFollow?: boolean;
  /** Whether this player completed that full word; every one is theirs when they play alone. */
  readonly completedByMe?: (cells: ReadonlyArray<Position>) => boolean;
}

/** The clue on show: the one in hand, or the last one that was; the grid opens with its next cell in hand. `goesOn`: the player completed its word and another has an empty cell (ADR-0129 §13). */
export function useClueOnShow(nav: Nav, clues: ReadonlyArray<OrderedClue>, { entryAt, validatedPositions, lastWritten, resumeAt, lettersFollow = false, completedByMe = () => true }: Arrival) {
  const { currentClue } = nav;
  const inHand = currentClue ? clues.findIndex(({ key }) => key === `${currentClue.definition.position.row}:${currentClue.definition.position.col}:${currentClue.clue.arrow}`) : -1;
  const opening = () => {
    const isLocked = ({ row, col }: Position) => validatedPositions.has(posKey(row, col));
    return openingClue(clues, (cell) => isLocked(cell) || !!entryAt.get(posKey(cell.row, cell.col)), lastWritten, isLocked);
  };
  const [last, setLast] = useState(opening);
  useEffect(() => {
    if (inHand >= 0) setLast(inHand);
  }, [inHand]);
  const shown = inHand >= 0 ? inHand : last;
  const clue = clues[shown];

  // Once: whatever arrives later, the cursor belongs to the player.
  const arrived = useRef(false);
  const waitsAt = useRef<Position | null>(null);
  useEffect(() => {
    const open = (at: OrderedClue | undefined) => {
      const cell = at && nextCell(nav, at.cells);
      if (cell) nav.goTo(cell, at.across ? 'across' : 'down');
      return cell ?? null;
    };
    if (!arrived.current) {
      arrived.current = true;
      if (resumeAt) return;
      const cell = open(clue);
      if (lettersFollow && entryAt.size === 0) waitsAt.current = cell;
      return;
    }
    const waiting = waitsAt.current;
    if (!waiting) return;
    const at = nav.localCursor?.position;
    const key = posKey(waiting.row, waiting.col);
    const touched = (at && posKey(at.row, at.col) !== key) || nav.getEntryAt(waiting.row, waiting.col) !== (entryAt.get(key) ?? '');
    if (!touched && entryAt.size === 0) return;
    waitsAt.current = null;
    if (!touched) open(clues[opening()]);
  });

  const isFilled = ({ row, col }: Position) => nav.getEntryAt(row, col) !== '' || nav.isCellValidated(row, col);
  const toFill = clue?.cells.every(isFilled) && completedByMe(clue.cells) ? nextClueToFill(clues, shown, isFilled) : undefined;

  const stepClue = (dir: 1 | -1) => {
    const jump = dir === 1 && toFill !== undefined ? clues[toFill] : undefined;
    if (jump) return nav.goTo(nextCell(nav, jump.cells)!, jump.across ? 'across' : 'down');
    if (nav.localCursor) return nav.cycleClue(dir);
    // A finished grid opens with no cell in hand.
    const next = clues[(shown + dir + clues.length) % clues.length];
    if (next) nav.goTo(nextCell(nav, next.cells) ?? next.cells[0]!, next.across ? 'across' : 'down');
  };
  return { clue, stepClue, goesOn: toFill !== undefined };
}
