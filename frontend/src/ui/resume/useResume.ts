import { useState } from 'react';
import type { ResumeGrid } from '@/ui/home/homeModel';
import { sortGames, type ListedGame } from '@/ui/grids/gamesModel';
import { useLate } from '@/ui/lib/useLate';
import { gamesPlace, heldOrder, inOrder, leftBehind, resumeEntries, type ResumeEntry } from './resumeModel';

// The grids are there: a slow server of games does not hold them back for longer.
const GAMES_LATE_MS = 3_000;

export interface ResumeSources<G extends ListedGame = ListedGame> {
  readonly started: ReadonlyArray<ResumeGrid>;
  /** True while the grids may still change order. */
  readonly startedLoading: boolean;
  /** Without it, no game is offered. */
  readonly games?: { readonly list: ReadonlyArray<G>; readonly loading: boolean; readonly failed: boolean; /** True while these are the games of the last visit. */ readonly last?: true };
  /** False where no game is expected: the grids show at once, and no place is held for games that are late or out of reach. */
  readonly awaitGames?: boolean;
  /** Days to catch up on, after the rest, while there are fewer than `fillTo` entries. */
  readonly missed?: ReadonlyArray<ResumeGrid>;
  readonly fillTo?: number;
  /** Every grid that can be told about, those left out of this list included. */
  readonly grids?: ReadonlyArray<ResumeGrid>;
}

export interface Resume<G extends ListedGame = ListedGame> {
  /** Last played first when the list came; the order then holds until the page is left. */
  readonly entries: ReadonlyArray<ResumeEntry<G>>;
  readonly waiting: boolean;
  /** How many entries come before the place held for games that are late or out of reach; null when none is. */
  readonly place: number | null;
  /** How many entries the list of the last visit had, once drawn: from then on nothing takes nor leaves a place. */
  readonly steady?: number;
}

/** What the player began, grids and games in one list. */
export function useResume<G extends ListedGame>({ started, startedLoading, games, awaitGames = true, missed = [], fillTo = 0, grids = [...started, ...missed] }: ResumeSources<G>): Resume<G> {
  const gamesLoading = games?.loading === true && awaitGames;
  const gamesLate = useLate(!startedLoading && gamesLoading, GAMES_LATE_MS);
  const [held, setHeld] = useState<ReadonlyArray<string> | null>(null);
  const [drawn, setDrawn] = useState<ReadonlyArray<ResumeEntry<G>> | null>(null);
  // These games were somebody else's: back to the placeholders.
  if (drawn && !games?.last && (games?.loading || games?.failed)) {
    setHeld(null);
    setDrawn(null);
    return { entries: [], waiting: true, place: null };
  }
  // Once shown, the list stays, even while the games are asked for again.
  const waiting = held === null && (startedLoading || (gamesLoading && !gamesLate));
  const missing = awaitGames && (games?.loading === true || games?.failed === true);
  const current = games ? sortGames(games.list, new Date()).current : [];
  if (waiting) return { entries: [], waiting, place: null };
  if (drawn && held) {
    const listed = resumeEntries(started, current);
    const found = [...listed, ...leftBehind(drawn, listed, grids, games?.list ?? [])];
    const late = found.filter(({ key }) => !held.includes(key));
    if (late.length > 0) setHeld([...held, ...late.map(({ key }) => key)]);
    return { entries: inOrder(found, held), waiting, place: null, steady: drawn.length };
  }
  const listed = resumeEntries([...started, ...missed.slice(0, Math.max(0, fillTo - started.length - current.length))], current);
  const order = heldOrder(held ?? [], listed, missing);
  if (order !== held) setHeld(order);
  const entries = inOrder(listed, order);
  if (held === null && games?.last && entries.length > 0 && games.list.length > 0) setDrawn(entries);
  return { entries, waiting, place: gamesPlace(order, listed) };
}
