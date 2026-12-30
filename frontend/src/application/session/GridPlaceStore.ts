import type { Position } from '@/domain';

/** What a grid showed in its frame, with the sizes that tell whether it can be shown again as it was. */
export interface GridView {
  readonly scale: number;
  readonly x: number;
  readonly y: number;
  readonly whole: boolean;
  readonly single: boolean;
  /** The player picked this scale. */
  readonly chosen: boolean;
  readonly width: number;
  readonly height: number;
  readonly cell: number;
  readonly stride: number;
  readonly dpr: number;
  /** Where the page around the grid was scrolled to, and its height. */
  readonly pageTop: number;
  readonly pageHeight: number;
}

/** Where a player is in a grid: the cell in hand, its word, and what they see. */
export interface GridPlace {
  readonly position: Position;
  readonly direction: 'across' | 'down';
  readonly view: GridView;
}

/** The place in the grid this tab last showed, for a page that is loaded again; one at most, and never a letter. */
export interface GridPlaceStore {
  read(grid: string): GridPlace | null;
  keep(grid: string, place: GridPlace): void;
  forget(): void;
}
