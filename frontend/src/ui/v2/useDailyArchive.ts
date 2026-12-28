import { useEffect, useState } from 'react';
import { fetchAllDailySummaries, type DailySummary, type PuzzleRepository } from '@/application';

export interface DailyArchive {
  // Newest first; partial while `loading` is true. A known list is shown as complete while it is asked for again.
  readonly summaries: ReadonlyArray<DailySummary>;
  readonly loading: boolean;
  // True when the list stops where the server stopped answering.
  readonly failed?: boolean;
}

// Survives unmounts so coming back from a grid shows the calendar at once; keyed by repository to stay test- and session-scoped.
const lastArchives = new WeakMap<PuzzleRepository, ReadonlyArray<DailySummary>>();

/** Every published daily: the last known list first, then newest pages as they arrive. */
export function useDailyArchive(repository: PuzzleRepository, todayIso: string): DailyArchive {
  const [archive, setArchive] = useState<DailyArchive>(() => ({
    summaries: lastArchives.get(repository) ?? [],
    loading: !lastArchives.has(repository),
  }));

  useEffect(() => {
    let cancelled = false;
    const known = lastArchives.get(repository);
    // A partial refresh must not shrink a list the player is already browsing.
    const onProgress =
      known === undefined
        ? (summaries: ReadonlyArray<DailySummary>) => {
            if (!cancelled) setArchive({ summaries, loading: true });
          }
        : undefined;
    fetchAllDailySummaries(repository, todayIso, onProgress)
      .then((summaries) => {
        lastArchives.set(repository, summaries);
        if (!cancelled) setArchive({ summaries, loading: false });
      })
      .catch(() => {
        if (!cancelled) setArchive((shown) => ({ ...shown, loading: false, failed: true }));
      });
    return () => {
      cancelled = true;
    };
  }, [repository, todayIso]);

  return archive;
}
