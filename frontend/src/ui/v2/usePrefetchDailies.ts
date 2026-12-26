import { useEffect } from 'react';
import type { PuzzleRepository } from '@/application';

const START_DELAY_MS = 800;
const MAX_PREFETCHED = 40;

/** Loads the given days' grids in the background, in order, so opening one needs no network. */
export function usePrefetchDailies(repository: PuzzleRepository, dates: ReadonlyArray<string>): void {
  const key = dates.slice(0, MAX_PREFETCHED).join(',');
  useEffect(() => {
    const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
    if (key === '' || connection?.saveData === true) return;
    let cancelled = false;
    const run = async () => {
      // One at a time: a tapped grid must not queue behind the whole month, nor trip the API rate limit.
      for (const date of key.split(',')) {
        if (cancelled) return;
        try {
          await repository.fetchDaily(date);
        } catch {
          // A failed prefetch is not the player's problem; the tap-to-fetch path still works.
        }
      }
    };
    const timer = setTimeout(() => void run(), START_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [repository, key]);
}
