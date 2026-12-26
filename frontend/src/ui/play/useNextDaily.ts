import { useEffect, useMemo, useState } from 'react';
import { fetchAllDailySummaries, type DailySummary, type PuzzleRepository } from '@/application';
import { countFilledCells, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { deriveDayInfos, isoUtcDate, pickNextDaily } from '@/ui/v2/dailyCalendarModel';

export interface FinishedDaily {
  // Date of the grid just solved; null while unknown.
  readonly date: string | null;
  readonly next: DailySummary | null;
}

const UNKNOWN: FinishedDaily = { date: null, next: null };

/** Once a daily is finished, finds its date and the newest other grid the player can open. */
export function useNextDaily({
  puzzleId,
  finished,
  isSubscriber,
  puzzleRepository,
  soloEntriesStore,
}: {
  readonly puzzleId: string;
  readonly finished: boolean;
  readonly isSubscriber: boolean;
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
}): FinishedDaily {
  const [summaries, setSummaries] = useState<ReadonlyArray<DailySummary> | null>(null);

  useEffect(() => {
    if (!finished) return;
    let cancelled = false;
    fetchAllDailySummaries(puzzleRepository, isoUtcDate(new Date()))
      .then((items) => {
        if (!cancelled) setSummaries(items);
      })
      // The win screen still offers the calendar when the list is unavailable.
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [finished, puzzleRepository]);

  return useMemo(() => {
    if (summaries === null) return UNKNOWN;
    const days = soloEntriesStore.readTogether(() =>
      deriveDayInfos(
        summaries,
        (id) => ({ locked: soloEntriesStore.loadLockedCells(id).length, filled: countFilledCells(soloEntriesStore, id) }),
        isoUtcDate(new Date()),
        !isSubscriber,
      ),
    );
    return {
      date: summaries.find((s) => s.id === puzzleId)?.date ?? null,
      next: pickNextDaily(days.values(), puzzleId),
    };
  }, [summaries, soloEntriesStore, puzzleId, isSubscriber]);
}
