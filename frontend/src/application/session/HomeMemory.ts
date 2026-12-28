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
}

/** What a grid is, never how far the player got: progress is always read from the device's own grids. */
export interface KeptHome {
  /** The account the custom grids belong to; null for a guest. */
  readonly player: string | null;
  readonly subscriber: boolean;
  readonly dailies: ReadonlyArray<DailySummary>;
  readonly customs: ReadonlyArray<CustomPuzzleSummary>;
  readonly today?: KeptToday;
  readonly games?: KeptGames;
}

// The grids the home last showed, so that its first frame after a reload already has its final shape.
export interface HomeMemory {
  /** `null` when this browser has never shown a player's home to the end. */
  load(): KeptHome | null;
  remember(part: Partial<KeptHome>): void;
}
