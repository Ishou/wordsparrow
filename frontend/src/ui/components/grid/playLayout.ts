import type { ArrowDirection, DefinitionClue } from '@/domain';
import { READABLE_CELL_PX } from '@/ui/play/camera';

// Fixed board geometry shared by the solo + co-op grids: the grid never reflows — PanZoom scales/pans it.
const CELL = 56;
const GAP = 2;
const EDGE = 1.5;
// A whole grid this close to the size it is played at has no close view to add.
const ALMOST = 0.95;
// In place of the 1.95 em for a cell of 56 px, in `Cell`.
const LARGE_LETTER = (16 / 56) * (2.35 / 1.95);

export interface BoardGeometry {
  readonly cell: number;
  readonly gap: number;
  /** From one cell to the next. */
  readonly stride: number;
  /** Of a letter cell, at its foot and on its right. */
  readonly edge: number;
  /** Pixels of the screen in one px. */
  readonly dpr: number;
  /** Under this size on screen, the whole grid is a map and is played from closer. */
  readonly readable: number;
  /** Size of the letters, where they are larger than usual. */
  readonly letters?: number;
}

/** The browser rounds each cell to the pixels of the screen: any fraction left here makes some gaps wider than others. */
export function boardGeometry(dpr: number, large?: number): BoardGeometry {
  const whole = (px: number) => Math.max(1, Math.round(px * dpr));
  const cell = whole(large ?? CELL);
  return { cell: cell / dpr, gap: whole(GAP) / dpr, stride: (cell + whole(GAP)) / dpr, edge: Math.max(1, Math.ceil(EDGE * dpr - 0.5)) / dpr, dpr, ...(large === undefined ? { readable: READABLE_CELL_PX } : { readable: large * ALMOST, letters: large * LARGE_LETTER }) };
}

export interface GridWindow {
  readonly width: number;
  readonly height: number;
  readonly mouse: boolean;
}

/** The cells of a grid in large letters: as large as leaves several rows and the words of five letters or so. */
export function largeCell({ width, height, mouse }: GridWindow): number {
  if (mouse && width >= 1024) return 92;
  const short = Math.min(width, height);
  if (!mouse && short >= 600) return width > height ? 84 : 104;
  return Math.min(height < 700 ? 64 : 74, Math.max(CELL, Math.floor(width / 5)));
}

// Per-letter stagger of the home mini-game's glow.
export const SOLVE_STAGGER_MS = 45;

export function posKey(row: number, col: number): string {
  return `${row},${col}`;
}

// A definition clue exits rightward (across) rather than downward — drives the stacked-def-cell sort.
export const exitsRight = (a: ArrowDirection): boolean => a === 'right' || a === 'right-down';

/** The clues of a cell from top to bottom, as it is drawn. */
export const stacked = (clues: readonly DefinitionClue[]): readonly DefinitionClue[] => [...clues].sort((x, y) => Number(!exitsRight(x.arrow)) - Number(!exitsRight(y.arrow)));
