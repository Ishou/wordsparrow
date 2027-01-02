import type { AuthoredEntry } from '@/domain';
import type { GridReportReason } from './AuthoredPuzzles';

interface GridOfPlayer {
  readonly id: string;
  readonly authorName: string;
  /** Only when its author gave it one. */
  readonly name?: string;
  readonly createdAt: string;
}

export interface ReportedGrid extends GridOfPlayer {
  readonly reports: ReadonlyArray<{ readonly reason: GridReportReason; readonly count: number }>;
  readonly lastReportedAt: string;
}

export interface RemovedGrid extends GridOfPlayer {
  readonly removedAt: string;
  /** Until then it can be put back; its text is erased after. */
  readonly keptUntil: string;
}

export interface ModeratedGrid extends GridOfPlayer {
  /** What the author wrote, not the words the site added. */
  readonly entries: readonly AuthoredEntry[];
  /** Present on a removed grid only. */
  readonly keptUntil?: string;
}

/** What the maintainer does with the grids of players (ADR-0132 §4). Calls reject with an `AuthoredPuzzleError`, `gone` when no text is left. */
export interface GridModeration {
  /** Every grid with open reports, the latest reported first. */
  reported(): Promise<readonly ReportedGrid[]>;
  /** Every grid that can still be put back, the latest removed first. */
  removed(): Promise<readonly RemovedGrid[]>;
  /** Any grid, reported or not, removed or not. */
  read(id: string): Promise<ModeratedGrid>;
  dismiss(id: string): Promise<void>;
  remove(id: string): Promise<void>;
  restore(id: string): Promise<void>;
  /** For good. */
  erase(id: string): Promise<void>;
}
