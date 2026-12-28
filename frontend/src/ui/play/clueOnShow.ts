import type { OrderedClue } from '@/ui/components/grid/orderClues';
import type { GridNavigation } from '@/ui/components/grid/useGridNavigation';

type Nav = Pick<GridNavigation, 'localCursor' | 'getEntryAt' | 'isCellValidated' | 'goTo' | 'cycleClue' | 'enterLetter'>;

/** The cell to write next in this word: the first empty one, or the first open one once the word is full. */
export function nextCell(nav: Pick<Nav, 'getEntryAt' | 'isCellValidated'>, { cells }: OrderedClue) {
  const open = cells.filter((p) => !nav.isCellValidated(p.row, p.col));
  return open.find((p) => nav.getEntryAt(p.row, p.col) === '') ?? open[0];
}

/** The arrows and the on-screen letters, which start from the clue on show while no cell is in hand. */
export function clueOnShow(nav: Nav, clues: ReadonlyArray<OrderedClue>, shown: number) {
  /** Takes the cell to write next in this word, and says whether it is empty. */
  const take = (clue: OrderedClue): boolean => {
    const cell = nextCell(nav, clue) ?? clue.cells[0]!;
    nav.goTo(cell, clue.across ? 'across' : 'down');
    return nav.getEntryAt(cell.row, cell.col) === '';
  };
  return {
    stepClue: (dir: 1 | -1) => {
      const next = clues[(shown + dir + clues.length) % clues.length];
      if (nav.localCursor) nav.cycleClue(dir);
      else if (next) take(next);
    },
    typeLetter: (letter: string) => {
      const clue = clues[shown];
      // A full word keeps its letters: the first key only shows which one the next would replace.
      if (nav.localCursor || !clue || take(clue)) nav.enterLetter(letter);
    },
  };
}
