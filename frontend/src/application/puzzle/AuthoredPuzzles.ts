import type { AuthoredEntry, Puzzle } from '@/domain';

export interface AuthoredPuzzleSummary {
  readonly id: string;
  readonly width: number;
  readonly height: number;
  /** As their author typed them. */
  readonly entries: readonly AuthoredEntry[];
  readonly createdAt: string;
  readonly name?: string;
}

export type AuthoredPuzzleErrorKind = 'subscription-required' | 'signed-out' | 'already-generating' | 'busy' | 'enough-for-today' | 'do-not-fit' | 'refused' | 'gone' | 'lost' | 'failed';

export class AuthoredPuzzleError extends Error {
  /** `lost` when something in front of the server gave up: the work asked for can still be done. */
  readonly kind: AuthoredPuzzleErrorKind;
  /** For `do-not-fit` and `refused`: which of the entries sent. */
  readonly entryIndexes: readonly number[];
  constructor(kind: AuthoredPuzzleErrorKind, message: string, entryIndexes: readonly number[] = []) {
    super(message);
    this.name = 'AuthoredPuzzleError';
    this.kind = kind;
    this.entryIndexes = entryIndexes;
  }
}

export type GridReportReason = 'insult' | 'private_person' | 'sexual_or_violent' | 'other';

/** Grids made from a player's own words (ADR-0132); each call rejects with an `AuthoredPuzzleError`. */
export interface AuthoredPuzzles {
  create(entries: readonly AuthoredEntry[]): Promise<Puzzle>;
  /** Every one, newest first. */
  list(): Promise<readonly AuthoredPuzzleSummary[]>;
  /** The newest page only. */
  latest(): Promise<readonly AuthoredPuzzleSummary[]>;
  /** Gives back the name as the server keeps it; nothing when the grid is left without one. */
  rename(id: string, name: string): Promise<string | undefined>;
  remove(id: string): Promise<void>;
  open(id: string): Promise<Puzzle>;
  report(id: string, reason: GridReportReason): Promise<void>;
}

/** A pair being written, which may still be half empty. */
export interface Draft {
  readonly entries: readonly AuthoredEntry[];
  readonly open: AuthoredEntry;
}

/** The author's words stay in this browser until they ask for the grid. It keeps one draft, with the player it belongs to. */
export interface AuthoredDrafts {
  /** Nothing when there is none, or when it is another player's. */
  load(player: string): Draft | undefined;
  save(player: string, draft: Draft): void;
  /** Forgets this player's draft, or whoever's it is. */
  clear(player?: string): void;
  /** Tells when another tab saved, or left nothing for anyone; gives back the way to stop. */
  watch(changed: (nothingLeft: boolean) => void): () => void;
}
