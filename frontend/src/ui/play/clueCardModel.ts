import type { OrderedClue } from '@/ui/components/grid/orderClues';
import { posKey } from '@/ui/components/grid/playLayout';
import type { GridNavigation } from '@/ui/components/grid/useGridNavigation';
import type { ClueCardProps } from './ClueCard';

/** The clue on show, with what is already written in its word; `seatAt` says who found a letter of a shared game. */
export function clueCard(clue: OrderedClue, nav: Pick<GridNavigation, 'getEntryAt' | 'localCursor' | 'isCellValidated' | 'goTo'>, onPrev: () => void, onNext: () => void, seatAt?: ReadonlyMap<string, number>): ClueCardProps {
  const cursor = nav.localCursor?.position;
  const current = clue.cells.findIndex(({ row, col }) => row === cursor?.row && col === cursor.col);
  return {
    clue,
    letters: clue.cells.map(({ row, col }) => nav.getEntryAt(row, col)),
    locked: clue.cells.map(({ row, col }) => nav.isCellValidated(row, col)),
    seats: clue.cells.map(({ row, col }) => seatAt?.get(posKey(row, col))),
    current: current < 0 ? undefined : current,
    onLetter: (index) => nav.goTo(clue.cells[index], clue.across ? 'across' : 'down'),
    onPrev,
    onNext,
  };
}
