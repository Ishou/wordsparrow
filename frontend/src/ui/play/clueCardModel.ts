import type { OrderedClue } from '@/ui/components/grid/orderClues';
import type { GridNavigation } from '@/ui/components/grid/useGridNavigation';
import type { ClueCardProps } from './ClueCard';

/** The clue on show, with what is already written in its word. */
export function clueCard(clue: OrderedClue, nav: Pick<GridNavigation, 'getEntryAt' | 'localCursor' | 'isCellValidated' | 'goTo'>, onPrev: () => void, onNext: () => void): ClueCardProps {
  const cursor = nav.localCursor?.position;
  const current = clue.cells.findIndex(({ row, col }) => row === cursor?.row && col === cursor.col);
  return {
    clue,
    letters: clue.cells.map(({ row, col }) => nav.getEntryAt(row, col)),
    locked: clue.cells.map(({ row, col }) => nav.isCellValidated(row, col)),
    current: current < 0 ? undefined : current,
    onLetter: (index) => nav.goTo(clue.cells[index], clue.across ? 'across' : 'down'),
    onPrev,
    onNext,
  };
}
