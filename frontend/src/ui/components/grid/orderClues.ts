import type { Cell, Position, Puzzle } from '@/domain';

// canonical across-then-down ordering — shared by PlayScreen and LiveCoopScreen so the two can't drift

export interface OrderedClue {
  readonly key: string;
  readonly startRow: number;
  readonly startCol: number;
  readonly across: boolean;
  readonly text: string;
  readonly byAuthor?: boolean;
  /** Places in the word a hyphen comes before. */
  readonly separators?: readonly number[];
  readonly cells: Position[];
}

export const clueKey = ({ row, col }: Position, arrow: string) => `${row}:${col}:${arrow}`;

function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

export function orderClues(puzzle: Puzzle): OrderedClue[] {
  const byPos = new Map<string, Cell>();
  for (const c of puzzle.cells) byPos.set(posKey(c.position.row, c.position.col), c);

  const list: OrderedClue[] = [];
  for (const cell of puzzle.cells) {
    if (cell.kind !== 'definition') continue;
    for (const clue of cell.clues) {
      const a = clue.arrow;
      const startDr = a === 'down' || a === 'down-right' ? 1 : 0;
      const startDc = a === 'right' || a === 'right-down' ? 1 : 0;
      const dr = a === 'down' || a === 'right-down' ? 1 : 0;
      const dc = a === 'right' || a === 'down-right' ? 1 : 0;
      const across = a === 'right' || a === 'down-right';
      const cells: Position[] = [];
      let r = cell.position.row + startDr;
      let c = cell.position.col + startDc;
      while (r >= 0 && r < puzzle.height && c >= 0 && c < puzzle.width) {
        const nx = byPos.get(posKey(r, c));
        if (!nx || nx.kind !== 'letter') break;
        cells.push({ row: r, col: c });
        r += dr;
        c += dc;
      }
      if (cells.length === 0) continue;
      list.push({
        key: clueKey(cell.position, a),
        startRow: cell.position.row + startDr,
        startCol: cell.position.col + startDc,
        across,
        text: clue.text,
        byAuthor: clue.byAuthor,
        separators: clue.separators,
        cells,
      });
    }
  }
  list.sort((x, y) => x.startRow - y.startRow || x.startCol - y.startCol || (x.across === y.across ? 0 : x.across ? -1 : 1));
  return list;
}

/** Words that the cells just locked complete, in the order of the clues; a lone letter is no word. */
export function wordsFoundWith(clues: ReadonlyArray<OrderedClue>, justLocked: ReadonlyArray<Position>, isLocked: (cell: Position) => boolean): OrderedClue[] {
  const isNew = (cell: Position) => justLocked.some(({ row, col }) => row === cell.row && col === cell.col);
  return clues.filter(({ cells }) => cells.length > 1 && cells.some(isNew) && cells.every(isLocked));
}

/** Index of the first clue after `from` with a letter to write, back to the start after the last one; none on a full grid. */
export function nextClueToFill(clues: ReadonlyArray<OrderedClue>, from: number, isFilled: (cell: Position) => boolean): number | undefined {
  return clues.map((_, i) => (from + 1 + i) % clues.length).find((i) => !clues[i]!.cells.every(isFilled));
}

/** Index of the clue a grid opens on: the word last written in, or the next one with a letter to find; on a full grid, the first one not confirmed. */
export function openingClue(clues: ReadonlyArray<OrderedClue>, isFilled: (cell: Position) => boolean, lastWritten?: Position, isLocked = isFilled): number {
  const written = (i: number) => clues[i]!.cells.filter(isFilled).length;
  const isOpen = (i: number) => written(i) < clues[i]!.cells.length;
  const here = clues.flatMap(({ cells }, i) => (cells.some(({ row, col }) => row === lastWritten?.row && col === lastWritten.col) ? [i] : []));
  // Two words cross on the last letter: the fuller one was being written.
  const inProgress = here.filter(isOpen).sort((a, b) => written(b) - written(a))[0];
  if (inProgress !== undefined) return inProgress;
  const from = here[0] ?? 0;
  for (let i = 0; i < clues.length; i++) if (isOpen((from + i) % clues.length)) return (from + i) % clues.length;
  return Math.max(0, clues.findIndex(({ cells }) => !cells.every(isLocked)));
}
