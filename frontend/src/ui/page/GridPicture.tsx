import { useMemo } from 'react';
import { Cell, DefCell } from '@/design-system';
import type { Puzzle } from '@/domain';
import { orderClues } from '@/ui/components/grid/orderClues';
import { posKey, stacked } from '@/ui/components/grid/playLayout';
import { FlatBoard } from './FlatBoard';
import { partOf, startOf } from './popUp';

export interface GridPictureProps {
  readonly puzzle: Puzzle;
  /** The author's own letters, for their eyes only; without them two empty words stand out. */
  readonly letters?: ReadonlyArray<{ readonly row: number; readonly column: number; readonly letter: string }>;
}

/** A few cells of a grid nobody has played yet, as they are in it; one the player has finished opens in `PopUpGrid`. */
export function GridPicture({ puzzle, letters }: GridPictureProps) {
  const letterAt = useMemo(() => new Map(letters?.map((l) => [posKey(l.row, l.column), l.letter])), [letters]);
  // Each of the author's letters counts as a finder of its own: the part that shows most of them wins.
  const part = useMemo(() => partOf(puzzle, letters && new Map([...letterAt.keys()].map((key, i) => [key, i]))), [puzzle, letters, letterAt]);
  const cellAt = new Map(puzzle.cells.map((cell) => [posKey(cell.position.row, cell.position.col), cell]));
  const own = new Set(orderClues(puzzle).map(({ cells }) => cells.map(({ row, col }) => posKey(row, col))).filter((word) => word.every((key) => part.written.has(key) && letterAt.has(key))).flat());
  const spots = Array.from({ length: part.rows * part.columns }, (_, i) => ({ row: part.row + Math.floor(i / part.columns), col: part.col + (i % part.columns) }));
  const arrowsTo = (at: string) => spots.flatMap(({ row, col }) => {
    const cell = cellAt.get(posKey(row, col));
    return cell?.kind === 'definition' ? cell.clues.flatMap(({ arrow }) => { const start = startOf(cell.position, arrow); return posKey(start.row, start.col) === at ? [arrow] : []; }) : [];
  });
  return (
    <FlatBoard columns={part.columns} bird="stands">
      {spots.map(({ row, col }) => {
        const key = posKey(row, col);
        const cell = cellAt.get(key);
        if (cell?.kind === 'definition') {
          const all = stacked(cell.clues);
          // A clue whose word is out of view leaves its room to the other one.
          const pointing = all.filter(({ arrow }) => { const start = startOf(cell.position, arrow); return spots.some((spot) => spot.row === start.row && spot.col === start.col); });
          const clues = pointing.length > 0 ? pointing : all;
          return <DefCell key={key} inPicture clues={clues.map(({ text }) => text)} authorClues={clues.map(({ byAuthor }) => byAuthor ?? false)} />;
        }
        if (cell?.kind !== 'letter') return <span key={key} />;
        return <div key={key} data-cell=""><Cell state={(letters ? own : part.chosen).has(key) ? 'activeWord' : 'empty'} letter={own.has(key) ? letterAt.get(key) : undefined} arrows={arrowsTo(key)} /></div>;
      })}
    </FlatBoard>
  );
}
