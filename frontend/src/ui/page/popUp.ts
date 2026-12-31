import type { ArrowDirection, Position, Puzzle } from '@/domain';
import { orderClues, type OrderedClue } from '@/ui/components/grid/orderClues';
import { exitsRight, posKey } from '@/ui/components/grid/playLayout';

/** One cell of the board with the gap after it, in units of the drawing. */
export const CELL = 30;
/** The board past its cells, on each side. */
export const MARGIN = 5;
export const TILT = 40;
const SIN = Math.sin((TILT * Math.PI) / 180);
const COS = Math.cos((TILT * Math.PI) / 180);
// The paper that frames the back leaf, then the thickness of the board.
const FOOT = 5;

/** Where the leaves of the card stand, for a board of this size. */
export function popUpLayout(columns: number, rows: number) {
  const board = { width: columns * CELL + 2 * MARGIN, height: rows * CELL + 2 * MARGIN };
  // Far enough for the first row to stay readable, whatever the shape of the board.
  const eye = Math.max(2.8 * board.height, 3.2 * board.width);
  const zoomAt = (y: number) => eye / (eye - y * SIN);
  const width = board.width * zoomAt(board.height);
  const fold = board.width * 0.705;
  /** Where a point of the flat board is seen, and how much larger. */
  const seen = (x: number, y: number) => {
    const zoom = zoomAt(y);
    return { x: width / 2 + (x - board.width / 2) * zoom, y: fold + y * COS * zoom, zoom };
  };
  return { board, eye, width, fold, height: seen(0, board.height).y + FOOT, seen };
}

export const cellCentre = (at: number) => MARGIN + (at + 0.5) * CELL;

// Few enough for a clue to be read on a phone.
const COLUMNS = 6;
const ROWS = 5;
const FLOWERS = 3;

/** Where the word of an arrow starts, beside its definition. */
export const startOf = ({ row, col }: Position, arrow: ArrowDirection): Position => (exitsRight(arrow) ? { row, col: col + 1 } : { row: row + 1, col });

/** The part of a grid its card shows. */
export interface GridPart {
  readonly col: number;
  readonly row: number;
  readonly columns: number;
  readonly rows: number;
  /** Every cell of a word seen whole; the others stay empty. */
  readonly written: ReadonlySet<string>;
  /** The cells of the two words that cross and stand out. */
  readonly chosen: ReadonlySet<string>;
  /** Empty cells, far from one another. */
  readonly flowers: ReadonlyArray<Position>;
}

const apart = (a: Position, b: Position) => Math.hypot(a.row - b.row, a.col - b.col);

/** Always the same one for a grid: two whole words that cross, clues whose words are in view, then as many letters as can be; after a group game, by as many players as can be. */
export function partOf(puzzle: Puzzle, seatAt?: ReadonlyMap<string, number>): GridPart {
  const [columns, rows] = [Math.min(COLUMNS, puzzle.width), Math.min(ROWS, puzzle.height)];
  const words = orderClues(puzzle).filter(({ cells }) => cells.length > 1);
  let best: { readonly part: Omit<GridPart, 'flowers'>; readonly score: number } | undefined;
  for (let row = 0; row + rows <= puzzle.height; row += 1) {
    for (let col = 0; col + columns <= puzzle.width; col += 1) {
      const sees = (at: Position) => at.row >= row && at.row < row + rows && at.col >= col && at.col < col + columns;
      const clueOf = ({ key }: OrderedClue): Position => { const [r, c] = key.split(':').map(Number); return { row: r!, col: c! }; };
      const whole = words.filter(({ cells }) => cells.every(sees));
      const clued = whole.filter((word) => sees(clueOf(word)));
      let pair: readonly OrderedClue[] = [];
      const length = (some: readonly OrderedClue[]) => some.reduce((sum, { cells }) => sum + cells.length, 0);
      for (const across of clued.filter((word) => word.across)) {
        const keys = new Set(across.cells.map((c) => posKey(c.row, c.col)));
        for (const down of clued.filter((word) => !word.across && word.cells.some((c) => keys.has(posKey(c.row, c.col))))) if (length([across, down]) > length(pair)) pair = [across, down];
      }
      const written = new Set(whole.flatMap(({ cells }) => cells.map((c) => posKey(c.row, c.col))));
      const arrows = puzzle.cells.flatMap((cell) => (cell.kind === 'definition' && sees(cell.position) ? [cell.clues.map(({ arrow }) => sees(startOf(cell.position, arrow)))] : []));
      const astray = arrows.flat().filter((seen) => !seen).length + 10 * arrows.filter((some) => !some.includes(true)).length;
      const finders = new Set([...written].flatMap((key) => seatAt?.get(key) ?? []));
      const score = (pair.length > 0 ? 100 : 0) + 2 * length(pair) + written.size + (seatAt ? 2 * written.size + 6 * finders.size : 0) - 4 * astray;
      if (best && score <= best.score) continue;
      const alone = pair.length > 0 ? pair : clued.slice(0, 1);
      best = { score, part: { col, row, columns, rows, written, chosen: new Set(alone.flatMap(({ cells }) => cells.map((c) => posKey(c.row, c.col)))) } };
    }
  }
  const part = best!.part;
  const empty = puzzle.cells.flatMap(({ kind, position: at }) => (kind === 'letter' && at.row >= part.row && at.row < part.row + rows && at.col >= part.col && at.col < part.col + columns && !part.written.has(posKey(at.row, at.col)) ? [at] : []));
  const flowers: Position[] = [];
  while (flowers.length < FLOWERS) {
    const far = (at: Position) => Math.min(...flowers.map((other) => apart(at, other)), 9);
    const next = empty.filter((at) => far(at) >= 2).sort((a, b) => far(b) - far(a))[0];
    if (!next) break;
    flowers.push(next);
  }
  return { ...part, flowers };
}
