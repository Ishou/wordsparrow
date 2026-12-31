import type { DefinitionCell, Puzzle } from '@/domain';
import { posKey } from '@/ui/components/grid/playLayout';

/** One cell of the board, in units of the drawing. */
export const CELL = 30;
/** The board past its cells, on each side. */
export const MARGIN = 9.6;
export const TILT = 50;
const SIN = Math.sin((TILT * Math.PI) / 180);
const COS = Math.cos((TILT * Math.PI) / 180);
// The paper that frames the back leaf, then the thickness of the board.
const FOOT = 5;

/** Where the leaves of the card stand, for a board of this size. */
export function popUpLayout(columns: number, rows: number) {
  const board = { width: columns * CELL + 2 * MARGIN, height: rows * CELL + 2 * MARGIN };
  // Far enough for the first row to stay readable, whatever the shape of the grid.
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
export type PopUpLayout = ReturnType<typeof popUpLayout>;

export const cellCentre = (at: number) => MARGIN + (at + 0.5) * CELL;

// From a definition: where its word starts, then which way it goes.
const WORD_PATH = { right: [0, 1, 0, 1], down: [1, 0, 1, 0], 'right-down': [0, 1, 1, 0], 'down-right': [1, 0, 0, 1] } as const;

function allFound({ position, clues }: DefinitionCell, letters: ReadonlySet<string>, found: ReadonlySet<string>): boolean {
  return clues.every(({ arrow }) => {
    const [startRow, startCol, down, across] = WORD_PATH[arrow];
    for (let row = position.row + startRow, col = position.col + startCol; letters.has(posKey(row, col)); row += down, col += across) {
      if (!found.has(posKey(row, col))) return false;
    }
    return true;
  });
}

const FLOWERS = 4;

/** The slot the tree comes out of, near the right of the first row, never a letter; then the few definitions in flower, spread over the board. */
export function plant({ cells, width }: Puzzle, found?: ReadonlySet<string>) {
  const letters = new Set(cells.flatMap(({ kind, position }) => (kind === 'letter' ? [posKey(position.row, position.col)] : [])));
  const fromIdeal = (col: number) => Math.abs(col - 0.78 * (width - 1));
  const tree = cells.filter(({ kind, position }) => kind !== 'letter' && position.row === 0).sort((a, b) => fromIdeal(a.position.col) - fromIdeal(b.position.col))[0]?.position;
  const inFlower = cells.filter((cell): cell is DefinitionCell => cell.kind === 'definition' && (!found || allFound(cell, letters, found))).map(({ position }) => position);
  const others = inFlower.filter((position) => position !== tree);
  const step = Math.max(1, others.length / FLOWERS);
  const flowers = others.filter((_, i) => Math.floor((i + step / 2) / step) !== Math.floor((i - 1 + step / 2) / step)).slice(0, FLOWERS);
  return { tree, treeInFlower: found ? inFlower.some((position) => position === tree) : true, flowers };
}
