import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CustomPuzzles, PuzzleRepository } from '@/application';
import type { ProgressSyncService } from '@/application/progress';
import { countFilledCells, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import { useOptionalAuth } from '@/ui/components/auth';
import { useCanSubscribe } from '@/ui/components/billing';
import { useProgressRevision } from '@/ui/lib/useProgressRevision';
import { deriveDayInfos, isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { useCustomGrids } from '@/ui/v2/useCustomGrids';
import { useDailyArchive } from '@/ui/v2/useDailyArchive';
import {
  deriveAction,
  deriveCatchUp,
  deriveStarted,
  deriveToday,
  deriveWeek,
  minutesUntilNextGrid,
  type CatchUpGrid,
  type HomeAction,
  type StartedGrid,
  type TodayGrid,
  type WeekDay,
} from './homeModel';

export interface HomeModelDeps {
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly customPuzzles?: CustomPuzzles;
  readonly progressSyncService?: ProgressSyncService;
}

export interface HomeModel {
  readonly todayIso: string;
  readonly today: TodayGrid;
  readonly retryToday: () => void;
  readonly week: ReadonlyArray<WeekDay>;
  // Last played first, without today's grid.
  readonly started: ReadonlyArray<StartedGrid>;
  // Newest first, never a date kept for subscribers.
  readonly catchUp: ReadonlyArray<CatchUpGrid>;
  // True while `week`, `started` and `catchUp` may still grow.
  readonly listsLoading: boolean;
  readonly action: HomeAction;
  readonly minutesUntilNextGrid: number;
  // Null until the session is known, for a device without any trace of play.
  readonly isNewPlayer: boolean | null;
}

// Only what is the same for every player: a puzzle also carries the hints left to one of them.
type DailyFacts = Pick<Puzzle, 'id'> & { readonly total: number };
type DailyAnswer = { readonly iso: string; readonly result: DailyFacts | 'unavailable' | 'error' };

const factsOf = ({ id, cells }: Puzzle): DailyFacts => ({ id, total: cells.filter((cell) => cell.kind === 'letter').length });

// Survives unmounts, so that coming back to the home shows today's state at once.
const lastDailies = new WeakMap<PuzzleRepository, DailyAnswer>();
const lastDailyOf = (repository: PuzzleRepository, iso: string) => (lastDailies.get(repository)?.iso === iso ? lastDailies.get(repository) : undefined);

function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () => setNow(new Date());
    const timer = setInterval(refresh, 60_000);
    // Browsers pause timers of hidden pages.
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, []);
  return now;
}

/** Everything the home shows, from the device's progress first and the published lists as they arrive. */
export function useHomeModel({ puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService }: HomeModelDeps): HomeModel {
  const now = useMinuteClock();
  const todayIso = isoUtcDate(now);
  const canSubscribe = useCanSubscribe();
  const authStatus = useOptionalAuth()?.state.status ?? 'anon';
  const progressRevision = useProgressRevision(progressSyncService);

  const [answer, setAnswer] = useState<DailyAnswer | null>(() => lastDailyOf(puzzleRepository, todayIso) ?? null);
  const [attempt, setAttempt] = useState(0);
  const retryToday = useCallback(() => {
    setAnswer(null);
    setAttempt((n) => n + 1);
  }, []);
  useEffect(() => {
    let cancelled = false;
    const settle = (result: DailyAnswer['result']) => {
      if (!cancelled) setAnswer({ iso: todayIso, result });
    };
    puzzleRepository.fetchDaily().then(
      (puzzle) => {
        const result = puzzle ? factsOf(puzzle) : 'unavailable';
        if (puzzle) lastDailies.set(puzzleRepository, { iso: todayIso, result });
        settle(result);
      },
      // A failed refresh leaves the grid already shown.
      () => { if (!lastDailyOf(puzzleRepository, todayIso)) settle('error'); },
    );
    return () => {
      cancelled = true;
    };
  }, [puzzleRepository, todayIso, attempt]);

  const { summaries, loading: archiveLoading } = useDailyArchive(puzzleRepository, todayIso);
  const { grids: customGrids, loading: customLoading } = useCustomGrids(customPuzzles);

  const today = useMemo((): TodayGrid => {
    if (answer?.iso !== todayIso) return { status: 'loading' };
    if (typeof answer.result === 'string') return { status: answer.result };
    const { id, total } = answer.result;
    return deriveToday(total, progressOf(soloEntriesStore, id), soloEntriesStore.loadElapsed(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progressRevision stands for the stored progress read here
  }, [answer, todayIso, soloEntriesStore, progressRevision]);

  const lists = useMemo(() => {
    const infos = deriveDayInfos(summaries, (id) => progressOf(soloEntriesStore, id), todayIso, canSubscribe);
    const customs = customGrids.map((grid) => ({ grid, ...progressOf(soloEntriesStore, grid.id) }));
    return {
      week: deriveWeek(infos, todayIso),
      started: deriveStarted(infos.values(), customs, todayIso, (id) => soloEntriesStore.loadLastPlayed?.(id) ?? null).filter((grid) => grid.kind === 'custom' || !grid.today),
      catchUp: deriveCatchUp(infos.values(), todayIso),
      played: soloEntriesStore.hasAnyProgress?.() === true || [...infos.values()].some(({ filled }) => filled > 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progressRevision stands for the stored progress read here
  }, [summaries, customGrids, soloEntriesStore, todayIso, canSubscribe, progressRevision]);

  const { week, started, catchUp } = lists;
  const played = lists.played || today.status === 'started' || today.status === 'solved';
  const isNewPlayer = played || authStatus === 'authed' ? false : authStatus === 'loading' ? null : true;

  return {
    todayIso,
    today,
    retryToday,
    week,
    started,
    catchUp,
    listsLoading: archiveLoading || customLoading,
    action: deriveAction(today, started),
    minutesUntilNextGrid: minutesUntilNextGrid(now),
    isNewPlayer,
  };
}

function progressOf(store: SoloEntriesStore, puzzleId: string) {
  return { locked: store.loadLockedCells(puzzleId).length, filled: countFilledCells(store, puzzleId) };
}
