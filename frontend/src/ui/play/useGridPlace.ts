import { useEffect, useRef, useState } from 'react';
import type { GridPlace, GridPlaceStore } from '@/application/session/GridPlaceStore';
import type { Puzzle } from '@/domain';
import { orderClues } from '@/ui/components/grid/orderClues';

/** Where the player was in this grid before the page was loaded again; `null` when they come to it another way, or when it was finished meanwhile. */
export function useGridPlace(store: GridPlaceStore | undefined, grid: string, puzzle: Puzzle, finished: boolean): GridPlace | null {
  const [place] = useState(() => {
    const kept = finished ? null : store?.read(grid);
    const isThere = kept && orderClues(puzzle).some(({ across, cells }) => across === (kept.direction === 'across') && cells.some(({ row, col }) => row === kept.position.row && col === kept.position.col));
    return isThere ? kept : null;
  });
  return place;
}

/** Keeps the place each time the page may go away; `now` answers `null` once there is nothing to come back to. */
export function useKeepPlace(store: GridPlaceStore | undefined, grid: string, now: () => GridPlace | null): void {
  const latest = useRef(now);
  latest.current = now;
  useEffect(() => {
    if (!store) return;
    const keep = () => {
      const place = latest.current();
      if (place) store.keep(grid, place);
      else store.forget();
    };
    const onHide = () => {
      if (document.visibilityState === 'hidden') keep();
    };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', keep);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', keep);
      // A grid that gives way to another screen is left, not reloaded.
      store.forget();
    };
  }, [store, grid]);
}
