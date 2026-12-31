import type { LobbySummary } from '@/application/game';
import type { CustomPuzzleSummary, DailySummary } from '@/application/puzzle';
import type { Puzzle } from '@/domain';

export interface KeptToday {
  readonly iso: string;
  readonly id: string;
  readonly total: number;
}

/** A game as last seen: neither a name, nor the title, nor the code to join it. */
export type KeptGame = Pick<LobbySummary, 'id' | 'state' | 'playerCount' | 'lastActivityAt' | 'progress' | 'ownerless' | 'stillToFinish'> & {
  readonly players?: ReadonlyArray<{ readonly self: boolean; readonly seat?: number }>;
};

export interface KeptGameList {
  /** The account, or the session of a guest, they belong to. */
  readonly player: string;
  /** When this player was first seen here, in milliseconds. */
  readonly since: number;
  readonly list: ReadonlyArray<KeptGame>;
}

/** Unfinished games last seen, so that the home knows whether to wait for some. */
export interface KeptGames {
  readonly count: number;
  /** Counted from a game that was joined, not from the player's list. */
  readonly guess?: true;
  /** The latest, last played first. */
  readonly last?: KeptGameList;
}

/** A grid opened from a link or from a printed sheet, and begun here; who made it is not kept. */
export interface KeptReceived {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly total: number;
  /** The number of its sheet (ADR-0136). */
  readonly paper?: number;
}

/** What a grid is, never how far the player got: progress is always read from the device's own grids. */
export interface KeptHome {
  /** The account the custom grids belong to; null for a guest. */
  readonly player: string | null;
  readonly subscriber: boolean;
  readonly dailies: ReadonlyArray<DailySummary>;
  readonly customs: ReadonlyArray<CustomPuzzleSummary>;
  readonly today?: KeptToday;
  /** The last day whose flower was seen opening here. */
  readonly bloomed?: string;
  readonly games?: KeptGames;
  /** Newest first. */
  readonly received?: ReadonlyArray<KeptReceived>;
  /** A guest played a shared game here; stays true once these games are gone. */
  readonly playedTogether?: boolean;
}

// The grids the home last showed, so that its first frame after a reload already has its final shape.
export interface HomeMemory {
  /** `null` when this browser has never shown a player's home to the end. */
  load(): KeptHome | null;
  remember(part: Partial<KeptHome>): void;
  /** At sign-out, and when the player erases their data. */
  clear(): void;
}

/** Makes the home a player's one for a guest, with a place for the game they will find there. */
export function rememberSharedGame(memory: HomeMemory): void {
  const kept = memory.load();
  const expected = (gamesExpected(memory) ?? 0) > 0;
  if (kept?.playedTogether && expected) return;
  memory.remember({ playedTogether: true, ...(!expected && { games: { count: 1, guess: true } }) });
}

/** A past day or a custom grid opened here: the home knows it before the lists answer, and so puts it in its place at once. */
export function rememberOpened(memory: HomeMemory, { id, width, height, cells, custom, gridNumber, difficulty }: Puzzle, date: string | undefined): void {
  const kept = memory.load();
  if (!kept) return;
  const totalLetterCells = cells.filter(({ kind }) => kind === 'letter').length;
  if (custom) {
    if (kept.player === null || kept.customs.some((grid) => grid.id === id)) return;
    memory.remember({ customs: [{ id, width, height, confirmWords: custom.confirmWords, totalLetterCells, createdAt: new Date().toISOString() }, ...kept.customs] });
  } else if (date && !kept.dailies.some((day) => day.date === date)) {
    memory.remember({ dailies: [...kept.dailies, { id, date, gridNumber: gridNumber ?? 0, difficulty: difficulty ?? null, totalLetterCells }] });
  }
}

const MOST_RECEIVED = 20;

export const receivedOf = ({ id, width, height, cells, paper }: Puzzle): KeptReceived => ({ id, width, height, total: cells.filter(({ kind }) => kind === 'letter').length, ...(paper && { paper: paper.number }) });

export function rememberReceived(memory: HomeMemory, grid: KeptReceived): void {
  const received = memory.load()?.received ?? [];
  if (received[0]?.id !== grid.id) memory.remember({ received: [grid, ...received.filter(({ id }) => id !== grid.id)].slice(0, MOST_RECEIVED) });
}

/** Its author, or the site, took it away. */
function forget(memory: HomeMemory, isGone: (grid: KeptReceived) => boolean): void {
  const received = memory.load()?.received;
  if (received?.some(isGone)) memory.remember({ received: received.filter((grid) => !isGone(grid)) });
}
export const forgetReceived = (memory: HomeMemory, gone: string): void => forget(memory, ({ id }) => id === gone);
export const forgetPaper = (memory: HomeMemory, gone: number): void => forget(memory, ({ paper }) => paper === gone);

/** Undefined where nobody ever looked. */
export const gamesExpected = (memory: HomeMemory | undefined): number | undefined => memory?.load()?.games?.count;

// As many as the row of the home shows.
const MOST_GAMES = 12;

const keptOf = ({ id, state, playerCount, lastActivityAt, progress, ownerless, stillToFinish, players }: Omit<LobbySummary, 'code'>): KeptGame => ({
  id, state, playerCount, lastActivityAt, progress, ownerless, stillToFinish, players: players?.map(({ self, seat }) => ({ self, seat })),
});

/** The unfinished games the server just listed, last played first. */
export function rememberGames(memory: HomeMemory, player: string, games: ReadonlyArray<LobbySummary>): void {
  const before = memory.load()?.games?.last;
  const since = before?.player === player ? before.since : Date.now();
  memory.remember({ games: { count: games.length, last: { player, since, list: games.slice(0, MOST_GAMES).map(keptOf) } } });
}

/** The game being played, so that the next visit finds it first; null once nothing is left to play in it. */
export function rememberGame(memory: HomeMemory, player: string, id: string, now: (list: ReadonlyArray<KeptGame>) => Omit<LobbySummary, 'code'> | null): void {
  const games = memory.load()?.games;
  if (games?.last?.player !== player) return;
  const { last } = games;
  const game = now(last.list);
  if (!game) return forgetGame(memory, id);
  const others = last.list.filter((one) => one.id !== id);
  memory.remember({ games: { count: games.count + (others.length === last.list.length ? 1 : 0), last: { ...last, list: [keptOf(game), ...others].slice(0, MOST_GAMES) } } });
}

/** A game left, or that no longer exists: its place would show, then close. */
export function forgetGame(memory: HomeMemory, gone: string): void {
  const games = memory.load()?.games;
  if (games?.guess) memory.remember({ games: { count: 0 } });
  else if (games?.last?.list.some(({ id }) => id === gone)) memory.remember({ games: { count: Math.max(0, games.count - 1), last: { ...games.last, list: games.last.list.filter(({ id }) => id !== gone) } } });
}

/** Who is there is known: the games of anybody else leave the device. */
export function keepOnlyGamesOf(memory: HomeMemory, player: string): void {
  const games = memory.load()?.games;
  if (games?.last && games.last.player !== player) memory.remember({ games: { count: games.count } });
}
