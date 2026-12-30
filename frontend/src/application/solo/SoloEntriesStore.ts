// In application/ (not domain/): entry storage is a use-case concern, not a domain invariant.

export interface SoloEntry {
  readonly row: number;
  readonly column: number;
  readonly letter: string;
}

export interface SoloLockedCell {
  readonly row: number;
  readonly column: number;
}

export interface SoloEntriesStore {
  load(puzzleId: string): ReadonlyArray<SoloEntry>;
  save(puzzleId: string, row: number, column: number, letter: string | null): void;
  loadLockedCells(puzzleId: string): ReadonlyArray<SoloLockedCell>;
  lockCell(puzzleId: string, row: number, column: number): void;
  // Cells whose letter the player took from the solution (ADR-0135); they are locked too.
  loadRevealedCells?(puzzleId: string): ReadonlyArray<SoloLockedCell>;
  reveal?(puzzleId: string, letters: ReadonlyArray<SoloEntry>): void;
  // Any letter or the whole solution was shown; starting over does not undo it.
  isHelped?(puzzleId: string): boolean;
  markHelped?(puzzleId: string): void;
  // Number of hints already consumed on this puzzle (0 when none).
  // The hint counter is ephemeral React state; persisting the running
  // tally per-puzzle lets a page reload restore `hintsRemaining` from
  // `hintsAllowed - loadHintsUsed(puzzleId)`.
  loadHintsUsed(puzzleId: string): number;
  recordHintUsed(puzzleId: string): void;
  // Elapsed play time in seconds (0 when none) so a reload resumes instead of restarting.
  loadElapsed(puzzleId: string): number;
  saveElapsed(puzzleId: string, seconds: number): void;
  clearForPuzzle(puzzleId: string): void;
  // When a letter was last typed or erased, in ms; locked letters keep no time (ADR-0126), so null when none is known.
  loadLastPlayed?(puzzleId: string): number | null;
  hasAnyProgress?(): boolean;
}

// Distinct cells the player has content in — typed entries ∪ locked cells; solo grids only lock on full validation or hints, so progress UIs must count entries too.
export function countFilledCells(store: SoloEntriesStore, puzzleId: string): number {
  const keys = new Set<string>();
  for (const e of store.load(puzzleId)) if (e.letter !== '') keys.add(`${e.row}:${e.column}`);
  for (const c of store.loadLockedCells(puzzleId)) keys.add(`${c.row}:${c.column}`);
  return keys.size;
}

export interface SoloProgress {
  readonly locked: number;
  readonly filled: number;
  readonly helped?: boolean;
}

export const progressOf = (store: SoloEntriesStore, puzzleId: string): SoloProgress => ({
  locked: store.loadLockedCells(puzzleId).length,
  filled: countFilledCells(store, puzzleId),
  helped: store.isHelped?.(puzzleId) ?? false,
});

export interface SoloEntriesStoreDeps {
  readonly getSessionId: () => string;
  readonly storage: SoloEntriesStorage;
}

// Port implemented by infrastructure; tests inject an in-memory version.
export interface SoloEntriesStorage {
  loadEntries(sessionId: string, puzzleId: string): ReadonlyArray<SoloEntry>;
  saveLetter(
    sessionId: string,
    puzzleId: string,
    row: number,
    column: number,
    letter: string | null,
  ): void;
  loadLocked(sessionId: string, puzzleId: string): ReadonlyArray<SoloLockedCell>;
  lockCell(sessionId: string, puzzleId: string, row: number, column: number): void;
  loadRevealed?(sessionId: string, puzzleId: string): ReadonlyArray<SoloLockedCell>;
  reveal?(sessionId: string, puzzleId: string, letters: ReadonlyArray<SoloEntry>): void;
  isHelped?(sessionId: string, puzzleId: string): boolean;
  markHelped?(sessionId: string, puzzleId: string): void;
  loadHintsUsed(sessionId: string, puzzleId: string): number;
  recordHintUsed(sessionId: string, puzzleId: string): void;
  loadElapsed(sessionId: string, puzzleId: string): number;
  saveElapsed(sessionId: string, puzzleId: string, seconds: number): void;
  clearForPuzzle(sessionId: string, puzzleId: string): void;
  loadLastPlayed?(sessionId: string, puzzleId: string): number | null;
  hasAnyProgress?(sessionId: string): boolean;
}

// getSessionId() is called on every op so session rotation (RGPD erase → reseed) is transparent.
export function createSoloEntriesStore(deps: SoloEntriesStoreDeps): SoloEntriesStore {
  const { getSessionId, storage } = deps;
  return {
    load: (puzzleId) => storage.loadEntries(getSessionId(), puzzleId),
    save: (puzzleId, row, column, letter) =>
      storage.saveLetter(getSessionId(), puzzleId, row, column, letter),
    loadLockedCells: (puzzleId) => storage.loadLocked(getSessionId(), puzzleId),
    lockCell: (puzzleId, row, column) =>
      storage.lockCell(getSessionId(), puzzleId, row, column),
    loadRevealedCells: (puzzleId) => storage.loadRevealed?.(getSessionId(), puzzleId) ?? [],
    reveal: (puzzleId, letters) => storage.reveal?.(getSessionId(), puzzleId, letters),
    isHelped: (puzzleId) => storage.isHelped?.(getSessionId(), puzzleId) ?? false,
    markHelped: (puzzleId) => storage.markHelped?.(getSessionId(), puzzleId),
    loadHintsUsed: (puzzleId) => storage.loadHintsUsed(getSessionId(), puzzleId),
    recordHintUsed: (puzzleId) => storage.recordHintUsed(getSessionId(), puzzleId),
    loadElapsed: (puzzleId) => storage.loadElapsed(getSessionId(), puzzleId),
    saveElapsed: (puzzleId, seconds) => storage.saveElapsed(getSessionId(), puzzleId, seconds),
    clearForPuzzle: (puzzleId) => storage.clearForPuzzle(getSessionId(), puzzleId),
    loadLastPlayed: (puzzleId) => storage.loadLastPlayed?.(getSessionId(), puzzleId) ?? null,
    hasAnyProgress: () => storage.hasAnyProgress?.(getSessionId()) ?? false,
  };
}
