import { useMemo } from 'react';
import type { CustomPuzzles, PuzzleRepository } from '@/application';
import type { ProgressSyncService } from '@/application/progress';
import type { HomeMemory } from '@/application/session/HomeMemory';
import { progressOf, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { useCanSubscribe } from '@/ui/components/billing';
import { useOptionalAuth } from '@/ui/components/auth';
import { deriveReceived, deriveStarted, type ResumeGrid } from '@/ui/home/homeModel';
import { useCaughtUp } from '@/ui/lib/useCaughtUp';
import { useProgressRevision } from '@/ui/lib/useProgressRevision';
import { deriveDayInfos, monthOf, type DayInfo } from '@/ui/v2/dailyCalendarModel';
import { useCustomGrids } from '@/ui/v2/useCustomGrids';
import { useDailyArchive } from '@/ui/v2/useDailyArchive';
import { useTodayIso } from '@/ui/v2/useTodayIso';

export interface GridListsDeps {
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly customPuzzles?: CustomPuzzles;
  readonly progressSyncService?: ProgressSyncService;
  readonly homeMemory?: HomeMemory;
}

export interface GridLists {
  readonly todayIso: string;
  readonly infos: ReadonlyMap<string, DayInfo>;
  readonly earliestMonth: string;
  /** Unfinished grids, those received by link last. */
  readonly started: ReadonlyArray<ResumeGrid>;
  /** Ids of the grids solved to the end. */
  readonly finished: ReadonlyArray<string>;
  readonly archiveLoading: boolean;
  /** True while `started` and `finished` may still grow. */
  readonly startedLoading: boolean;
  /** True once the progress made on other devices is counted in. */
  readonly caughtUp: boolean;
}

/** The player's daily and custom grids with the progress stored on this device. */
export function useGridLists({ puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService, homeMemory }: GridListsDeps): GridLists {
  const todayIso = useTodayIso();
  const canSubscribe = useCanSubscribe();
  const auth = useOptionalAuth()?.state;
  const caughtUp = useCaughtUp(progressSyncService, auth?.status === 'authed' ? auth.whoami.userId : null);
  const progressRevision = useProgressRevision(progressSyncService);
  const { summaries, loading: archiveLoading } = useDailyArchive(puzzleRepository, todayIso);
  const { grids: customGrids, loading: customLoading } = useCustomGrids(customPuzzles);

  const lists = useMemo(() => {
    const infos = deriveDayInfos(summaries, (id) => progressOf(soloEntriesStore, id), todayIso, canSubscribe);
    const customs = customGrids.map((grid) => ({ grid, ...progressOf(soloEntriesStore, grid.id) }));
    const finished = [
      ...[...infos.values()].filter(({ status }) => status === 'done').map(({ summary }) => summary.id),
      ...customs.filter(({ grid, locked }) => locked >= grid.totalLetterCells).map(({ grid }) => grid.id),
    ];
    const lastPlayedOf = (id: string) => soloEntriesStore.loadLastPlayed?.(id) ?? null;
    const received = deriveReceived(homeMemory?.load()?.received ?? [], (id) => progressOf(soloEntriesStore, id), lastPlayedOf);
    return { infos, finished, started: [...deriveStarted(infos.values(), customs, todayIso, lastPlayedOf), ...received] };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progressRevision stands for the stored progress read here
  }, [summaries, customGrids, homeMemory, soloEntriesStore, todayIso, canSubscribe, progressRevision]);

  return {
    todayIso,
    ...lists,
    earliestMonth: monthOf(summaries.at(-1)?.date ?? todayIso),
    archiveLoading,
    startedLoading: archiveLoading || customLoading,
    caughtUp,
  };
}
