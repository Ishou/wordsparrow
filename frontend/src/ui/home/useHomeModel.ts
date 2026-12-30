import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CustomPuzzles, PuzzleRepository } from '@/application';
import type { ProgressSyncService } from '@/application/progress';
import type { HomeMemory } from '@/application/session/HomeMemory';
import { progressOf, type SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Puzzle } from '@/domain';
import { useOptionalAuth } from '@/ui/components/auth';
import { useCanSubscribe } from '@/ui/components/billing';
import { useCaughtUp } from '@/ui/lib/useCaughtUp';
import { useLate } from '@/ui/lib/useLate';
import { useProgressRevision } from '@/ui/lib/useProgressRevision';
import { deriveDayInfos, isoUtcDate } from '@/ui/v2/dailyCalendarModel';
import { useCustomGrids } from '@/ui/v2/useCustomGrids';
import { useDailyArchive } from '@/ui/v2/useDailyArchive';
import {
  deriveAction,
  deriveCatchUp,
  deriveReceived,
  deriveStarted,
  deriveToday,
  deriveWeek,
  minutesUntilNextGrid,
  type CatchUpGrid,
  type HomeAction,
  type ReceivedGrid,
  type StartedGrid,
  type TodayGrid,
  type WeekDay,
} from './homeModel';

export interface HomeModelDeps {
  readonly puzzleRepository: PuzzleRepository;
  readonly soloEntriesStore: SoloEntriesStore;
  readonly customPuzzles?: CustomPuzzles;
  readonly progressSyncService?: ProgressSyncService;
  readonly homeMemory?: HomeMemory;
}

export interface HomeModel {
  readonly todayIso: string;
  readonly today: TodayGrid;
  readonly retryToday: () => void;
  readonly week: ReadonlyArray<WeekDay>;
  // Last played first, without today's grid.
  readonly started: ReadonlyArray<StartedGrid>;
  /** Grids from a link, begun here. */
  readonly received: ReadonlyArray<ReceivedGrid>;
  // Newest first, never a date kept for subscribers.
  readonly catchUp: ReadonlyArray<CatchUpGrid>;
  // True while the lists are waited for and nothing tells what they will hold.
  readonly listsLoading: boolean;
  // `known` once every source has answered or failed, `late` when one of them takes too long.
  readonly count: 'waiting' | 'known' | 'late';
  readonly action: HomeAction;
  readonly minutesUntilNextGrid: number;
  // Null until the session is known, for a device without any trace of play.
  readonly isNewPlayer: boolean | null;
}

// Only what is the same for every player: a puzzle also carries the hints left to one of them.
type DailyFacts = Pick<Puzzle, 'id'> & { readonly total: number };
// The missed days on screen, and the one the main button may offer.
const KEPT_CATCH_UP = 5;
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
export function useHomeModel({ puzzleRepository, soloEntriesStore, customPuzzles, progressSyncService, homeMemory }: HomeModelDeps): HomeModel {
  const now = useMinuteClock();
  const todayIso = isoUtcDate(now);
  const [kept] = useState(() => homeMemory?.load() ?? null);
  const auth = useOptionalAuth()?.state;
  const authStatus = auth?.status ?? 'anon';
  const userId = auth?.status === 'authed' ? auth.whoami.userId : null;
  // Signed in last time, and nothing says otherwise yet.
  const presumedIn = auth !== undefined && auth.status !== 'authed' && typeof auth.lastName === 'string';
  const mayBeOffered = useCanSubscribe();
  const canSubscribe = presumedIn && kept?.subscriber ? false : mayBeOffered;
  const progressRevision = useProgressRevision(progressSyncService);

  const [answer, setAnswer] = useState<DailyAnswer | null>(() => lastDailyOf(puzzleRepository, todayIso) ?? (kept?.today?.iso === todayIso ? { iso: todayIso, result: kept.today } : null));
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
      () => { if (!cancelled) setAnswer((shown) => (shown?.iso === todayIso ? shown : { iso: todayIso, result: 'error' })); },
    );
    return () => {
      cancelled = true;
    };
  }, [puzzleRepository, todayIso, attempt]);

  const { summaries: archive, loading: archiveLoading, failed: archiveFailed } = useDailyArchive(puzzleRepository, todayIso);
  // A published grid does not change, so the kept ones stand in for the pages still to come.
  const summaries = useMemo(() => (kept && (archiveLoading || archiveFailed) ? [...kept.dailies, ...archive] : archive), [kept, archive, archiveLoading, archiveFailed]);
  const { grids: listedCustoms, loading: customLoading, failed: customFailed } = useCustomGrids(customPuzzles);
  const keptAreTheirs = kept !== null && (presumedIn || (userId !== null && kept.player === userId));
  const customGrids = keptAreTheirs && (presumedIn || customLoading || customFailed) ? kept.customs : listedCustoms;
  const caughtUp = useCaughtUp(progressSyncService, userId);
  const waiting = authStatus === 'loading' || archiveLoading || customLoading || !caughtUp;
  const late = useLate(waiting);

  const today = useMemo((): TodayGrid => {
    if (answer?.iso !== todayIso) return { status: 'loading' };
    if (typeof answer.result === 'string') return { status: answer.result };
    const { id, total } = answer.result;
    return deriveToday(total, progressOf(soloEntriesStore, id), soloEntriesStore.loadElapsed(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progressRevision stands for the stored progress read here
  }, [answer, todayIso, soloEntriesStore, progressRevision]);

  const lists = useMemo(() => {
    const infos = deriveDayInfos(summaries, (id) => progressOf(soloEntriesStore, id), todayIso, canSubscribe);
    const lastPlayedOf = (id: string) => soloEntriesStore.loadLastPlayed?.(id) ?? null;
    const customs = customGrids.map((grid) => ({ grid, ...progressOf(soloEntriesStore, grid.id) }));
    return {
      infos,
      week: deriveWeek(infos, todayIso),
      received: deriveReceived(kept?.received ?? [], (id) => progressOf(soloEntriesStore, id), lastPlayedOf),
      started: deriveStarted(infos.values(), customs, todayIso, lastPlayedOf).filter((grid) => grid.kind === 'custom' || !grid.today),
      catchUp: deriveCatchUp(infos.values(), todayIso),
      played: soloEntriesStore.hasAnyProgress?.() === true || [...infos.values()].some(({ filled }) => filled > 0),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- progressRevision stands for the stored progress read here
  }, [summaries, customGrids, kept, soloEntriesStore, todayIso, canSubscribe, progressRevision]);

  const { infos, week, started, received, catchUp } = lists;
  const played = lists.played || today.status === 'started' || today.status === 'solved';
  const isNewPlayer = played || kept?.playedTogether || presumedIn || authStatus === 'authed' ? false : authStatus === 'loading' ? null : true;

  const settled = !waiting && !archiveFailed && !customFailed && !presumedIn && isNewPlayer === false;
  useEffect(() => {
    if (!settled || !homeMemory) return;
    const dates = new Set([...week.map((day) => day.iso), ...started.flatMap((grid) => (grid.kind === 'daily' ? [grid.date] : [])), ...catchUp.slice(0, KEPT_CATCH_UP).map((grid) => grid.date)]);
    homeMemory.remember({
      player: userId,
      subscriber: !canSubscribe,
      dailies: [...dates].flatMap((date) => infos.get(date)?.summary ?? []),
      customs: customGrids,
    });
  }, [settled, homeMemory, userId, canSubscribe, infos, week, started, catchUp, customGrids]);
  useEffect(() => {
    if (homeMemory && isNewPlayer === false && answer !== null && typeof answer.result === 'object') homeMemory.remember({ today: { iso: answer.iso, id: answer.result.id, total: answer.result.total } });
  }, [homeMemory, isNewPlayer, answer]);

  return {
    todayIso,
    today,
    retryToday,
    week,
    started,
    received,
    catchUp,
    listsLoading: waiting && !late && !kept?.dailies.length,
    count: late ? 'late' : waiting ? 'waiting' : 'known',
    action: deriveAction(today, started),
    minutesUntilNextGrid: minutesUntilNextGrid(now),
    isNewPlayer,
  };
}

