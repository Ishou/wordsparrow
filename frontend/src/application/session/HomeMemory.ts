import type { CustomPuzzleSummary, DailySummary } from '@/application/puzzle';

export interface KeptToday {
  readonly iso: string;
  readonly id: string;
  readonly total: number;
}

/** Unfinished games last seen, so that the home knows whether to wait for some. */
export interface KeptGames {
  readonly count: number;
  /** Counted from a game that was joined, not from the player's list. */
  readonly guess?: true;
}

/** A grid made by somebody else, opened from a link and begun here; who made it is not kept. */
export interface KeptReceived {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  readonly total: number;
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

/** Undefined where nobody ever looked. */
export const gamesExpected = (memory: HomeMemory | undefined): number | undefined => memory?.load()?.games?.count;

/** A game left for good is not listed: its place would show, then close. */
export function forgetExpectedGame(memory: HomeMemory): void {
  if (memory.load()?.games?.guess) memory.remember({ games: { count: 0 } });
}
