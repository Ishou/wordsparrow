// Decorator that fires onMutate on each move so the sync layer can upload it; the timer alone is not one (ADR-0126).

import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';

export function createSyncingSoloEntriesStore(
  inner: SoloEntriesStore,
  onMutate: (puzzleId: string) => void,
): SoloEntriesStore {
  return {
    load: (puzzleId) => inner.load(puzzleId),
    loadLockedCells: (puzzleId) => inner.loadLockedCells(puzzleId),
    loadRevealedCells: (puzzleId) => inner.loadRevealedCells?.(puzzleId) ?? [],
    reveal: (puzzleId, letters) => {
      inner.reveal?.(puzzleId, letters);
      onMutate(puzzleId);
    },
    isHelped: (puzzleId) => inner.isHelped?.(puzzleId) ?? false,
    markHelped: (puzzleId) => {
      inner.markHelped?.(puzzleId);
      onMutate(puzzleId);
    },
    loadHintsUsed: (puzzleId) => inner.loadHintsUsed(puzzleId),
    loadElapsed: (puzzleId) => inner.loadElapsed(puzzleId),
    loadLastPlayed: (puzzleId) => inner.loadLastPlayed?.(puzzleId) ?? null,
    hasAnyProgress: () => inner.hasAnyProgress?.() ?? false,
    save: (puzzleId, row, column, letter) => {
      inner.save(puzzleId, row, column, letter);
      onMutate(puzzleId);
    },
    lockCell: (puzzleId, row, column) => {
      inner.lockCell(puzzleId, row, column);
      onMutate(puzzleId);
    },
    recordHintUsed: (puzzleId) => {
      inner.recordHintUsed(puzzleId);
      onMutate(puzzleId);
    },
    saveElapsed: (puzzleId, seconds) => {
      inner.saveElapsed(puzzleId, seconds);
    },
    clearForPuzzle: (puzzleId) => {
      inner.clearForPuzzle(puzzleId);
      onMutate(puzzleId);
    },
  };
}
