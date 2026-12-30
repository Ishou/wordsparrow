import { useState } from 'react';
import type { ResumeGrid } from '@/ui/home/homeModel';
import type { Games } from '@/ui/grids/useGames';
import { sortGames } from '@/ui/grids/gamesModel';
import { useLate } from '@/ui/lib/useLate';
import { gamesPlace, heldOrder, inOrder, resumeEntries, type ResumeEntry } from './resumeModel';

// The grids are there: a slow server of games does not hold them back for longer.
const GAMES_LATE_MS = 3_000;

export interface ResumeSources {
  readonly started: ReadonlyArray<ResumeGrid>;
  /** True while the grids may still change order. */
  readonly startedLoading: boolean;
  /** Absent when multiplayer is off. */
  readonly games?: Pick<Games, 'list' | 'loading' | 'failed'>;
  /** False where no game is expected: the grids show at once, and no place is held for games that are late or out of reach. */
  readonly awaitGames?: boolean;
  /** Days to catch up on, after the rest, while there are fewer than `fillTo` entries. */
  readonly missed?: ReadonlyArray<ResumeGrid>;
  readonly fillTo?: number;
}

export interface Resume {
  /** Last played first when the list came; the order then holds until the page is left. */
  readonly entries: ReadonlyArray<ResumeEntry>;
  readonly waiting: boolean;
  /** How many entries come before the place held for games that are late or out of reach; null when none is. */
  readonly place: number | null;
}

/** What the player began, grids and games in one list. */
export function useResume({ started, startedLoading, games, awaitGames = true, missed = [], fillTo = 0 }: ResumeSources): Resume {
  const gamesLoading = games?.loading === true && awaitGames;
  const gamesLate = useLate(!startedLoading && gamesLoading, GAMES_LATE_MS);
  const [held, setHeld] = useState<ReadonlyArray<string> | null>(null);
  // Once shown, the list stays, even while the games are asked for again.
  const waiting = held === null && (startedLoading || (gamesLoading && !gamesLate));
  const missing = awaitGames && (games?.loading === true || games?.failed === true);
  const current = games ? sortGames(games.list, new Date()).current : [];
  const found = resumeEntries([...started, ...missed.slice(0, Math.max(0, fillTo - started.length - current.length))], current);
  if (waiting) return { entries: [], waiting, place: null };
  const order = heldOrder(held ?? [], found, missing);
  if (order !== held) setHeld(order);
  return { entries: inOrder(found, order), waiting, place: gamesPlace(order, found) };
}
