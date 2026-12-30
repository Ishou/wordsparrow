import type { CustomPuzzleSummary, DailySummary } from '@/application/puzzle';

export interface KeptToday {
  readonly iso: string;
  readonly id: string;
  readonly total: number;
}

/** How tall the games were drawn at this window width: a name can take two lines. */
export interface KeptGames {
  readonly width: number;
  readonly rows: ReadonlyArray<number>;
  readonly seeAll: boolean;
  /** When each of them goes from the list by itself; null for one still played. */
  readonly until?: ReadonlyArray<number | null>;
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
}

// No window has this width, so the row takes its usual height.
const ONE_EXPECTED: KeptGames = { width: 0, rows: [1], seeAll: false };

/** Makes the home a player's one for a guest, with a place for the game they will find there. */
export function rememberSharedGame(memory: HomeMemory): void {
  const kept = memory.load();
  const expected = Boolean(kept?.games?.rows.length);
  if (kept?.playedTogether && expected) return;
  memory.remember({ playedTogether: true, ...(!expected && { games: ONE_EXPECTED }) });
}

/** The games to expect now, without those that have gone since. */
export function keptGames(memory: HomeMemory | undefined, now: number): KeptGames | undefined {
  const games = memory?.load()?.games;
  if (!games?.until) return games;
  const { until } = games;
  return { ...games, rows: games.rows.filter((_, i) => (until[i] ?? Infinity) > now) };
}

/** A game left for good is not listed: its place would show, then close. */
export function forgetExpectedGame(memory: HomeMemory): void {
  if (memory.load()?.games?.width === ONE_EXPECTED.width) memory.remember({ games: { ...ONE_EXPECTED, rows: [] } });
}
