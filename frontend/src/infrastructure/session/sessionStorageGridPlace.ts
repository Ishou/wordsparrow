import type { GridPlace, GridPlaceStore, GridView } from '@/application/session/GridPlaceStore';
import { pageIsForgotten } from './localStorageSession';

export const GRID_PLACE_KEY = 'wordsparrow.gridPlace';

const NUMBERS = ['scale', 'x', 'y', 'width', 'height', 'cell', 'stride', 'dpr', 'pageTop', 'pageHeight'] as const satisfies ReadonlyArray<keyof GridView>;
const POSITIVE = ['scale', 'width', 'height', 'cell', 'stride', 'dpr'] as const satisfies ReadonlyArray<keyof GridView>;
const FLAGS = ['whole', 'single', 'chosen'] as const satisfies ReadonlyArray<keyof GridView>;

function isPlace(kept: Partial<GridPlace> | undefined): kept is GridPlace {
  const { position, direction, view } = kept ?? {};
  return Number.isInteger(position?.row) && Number.isInteger(position?.col) && (direction === 'across' || direction === 'down')
    && !!view && NUMBERS.every((name) => Number.isFinite(view[name])) && POSITIVE.every((name) => view[name] > 0) && FLAGS.every((name) => typeof view[name] === 'boolean');
}

export const sessionStorageGridPlace: GridPlaceStore = {
  read(grid) {
    try {
      const kept = JSON.parse(globalThis.sessionStorage.getItem(GRID_PLACE_KEY) ?? 'null') as { readonly grid?: string; readonly place?: Partial<GridPlace> } | null;
      return kept?.grid === grid && isPlace(kept.place) ? kept.place : null;
    } catch {
      return null;
    }
  },
  keep(grid, place) {
    if (pageIsForgotten()) return;
    try {
      globalThis.sessionStorage.setItem(GRID_PLACE_KEY, JSON.stringify({ grid, place }));
    } catch {
      // Without storage, the grid opens on the last word written.
    }
  },
  forget() {
    try {
      globalThis.sessionStorage.removeItem(GRID_PLACE_KEY);
    } catch {
      // Nothing was kept.
    }
  },
};
