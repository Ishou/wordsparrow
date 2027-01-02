import type { Cell } from './Cell';

// `hintsRemaining` is server-authoritative per user; anonymous callers receive `hintsAllowed`.
export type Difficulty = 'facile' | 'moyen' | 'difficile';

export interface Puzzle {
  readonly id: string;
  readonly title: string;
  readonly language: string;
  readonly width: number;
  readonly height: number;
  readonly hintsAllowed: number;
  readonly hintsRemaining: number;
  /** Seconds until the next regenerated hint credit; `null` when the budget is full or the caller is anonymous. */
  readonly secondsUntilNextHint?: number | null;
  /** Seconds until the next allowed grid verification (ADR-0099); `null` when no cooldown is active or the caller is anonymous. */
  readonly secondsUntilNextVerify?: number | null;
  readonly cells: readonly Cell[];
  readonly difficulty?: Difficulty | null;
  readonly gridNumber?: number | null;
  /** Present only on a grid the player started at their own size (ADR-0128). */
  readonly custom?: { readonly confirmWords: boolean };
  /** Present only on a grid made from a player’s own words (ADR-0132). */
  readonly authored?: { readonly authorName: string; readonly name?: string };
  /** Present only on the grid of a printed sheet (ADR-0136). */
  readonly paper?: { readonly number: number };
}
