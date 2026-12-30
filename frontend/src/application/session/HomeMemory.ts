import type { CustomPuzzleSummary, DailySummary } from '@/application/puzzle';
import type { Puzzle } from '@/domain';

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

export function rememberReceived(memory: HomeMemory, grid: KeptReceived): void {
  const received = memory.load()?.received ?? [];
  if (received[0]?.id !== grid.id) memory.remember({ received: [grid, ...received.filter(({ id }) => id !== grid.id)].slice(0, MOST_RECEIVED) });
}

/** Its author, or the site, took it away. */
export function forgetReceived(memory: HomeMemory, gone: string): void {
  const received = memory.load()?.received;
  if (received?.some(({ id }) => id === gone)) memory.remember({ received: received.filter(({ id }) => id !== gone) });
}

/** Undefined where nobody ever looked. */
export const gamesExpected = (memory: HomeMemory | undefined): number | undefined => memory?.load()?.games?.count;

/** A game left for good is not listed: its place would show, then close. */
export function forgetExpectedGame(memory: HomeMemory): void {
  if (memory.load()?.games?.guess) memory.remember({ games: { count: 0 } });
}
