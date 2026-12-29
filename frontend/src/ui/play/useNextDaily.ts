import { useMemo } from 'react';
import type { PuzzleRepository } from '@/application';
import { countFilledCells, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { deriveWeek, type WeekDay } from '@/ui/home/homeModel';
import { deriveDayInfos, pickNextDaily, type DayInfo } from '@/ui/v2/dailyCalendarModel';
import { useDailyArchive } from '@/ui/v2/useDailyArchive';
import { useTodayIso } from '@/ui/v2/useTodayIso';

export interface FinishedDaily {
  readonly todayIso: string;
  // Date of the grid just solved; null while unknown.
  readonly date: string | null;
  readonly next: DayInfo | null;
  // The seven days ending today; empty when no grid could be listed.
  readonly week: ReadonlyArray<WeekDay>;
  readonly loading: boolean;
  // Nothing left to open today, on a list known to its end.
  readonly upToDate: boolean;
}

/** Around a finished daily: its date, the player's week, and the newest other grid they can open. */
export function useNextDaily({ puzzleId, isSubscriber, puzzleRepository, soloEntriesStore }: {
  readonly puzzleId: string;
  readonly isSubscriber: boolean;
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
}): FinishedDaily {
  const todayIso = useTodayIso();
  const { summaries, loading, failed = false } = useDailyArchive(puzzleRepository, todayIso);

  return useMemo(() => {
    const days = deriveDayInfos(
      summaries,
      (id) => ({ locked: soloEntriesStore.loadLockedCells(id).length, filled: countFilledCells(soloEntriesStore, id) }),
      todayIso,
      !isSubscriber,
    );
    const next = pickNextDaily(days.values(), puzzleId);
    return {
      todayIso,
      date: summaries.find((s) => s.id === puzzleId)?.date ?? null,
      next,
      week: loading || summaries.length > 0 ? deriveWeek(days, todayIso) : [],
      loading,
      upToDate: next === null && summaries.length > 0 && !loading && !failed,
    };
  }, [summaries, loading, failed, soloEntriesStore, puzzleId, isSubscriber, todayIso]);
}
