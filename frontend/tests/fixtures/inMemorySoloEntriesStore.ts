import type { SoloEntriesStore, SoloEntry, SoloLockedCell } from '@/application/solo/SoloEntriesStore';

/** A complete `SoloEntriesStore` that lives in memory. */
export function createInMemorySoloEntriesStore(): SoloEntriesStore {
  const grids = new Map<string, { entries: SoloEntry[]; locked: SoloLockedCell[]; hints: number; elapsed: number }>();
  const grid = (id: string) => {
    const found = grids.get(id) ?? { entries: [], locked: [], hints: 0, elapsed: 0 };
    grids.set(id, found);
    return found;
  };
  return {
    load: (id) => [...grid(id).entries],
    save: (id, row, column, letter) => {
      const g = grid(id);
      g.entries = g.entries.filter((e) => e.row !== row || e.column !== column);
      if (letter !== null) g.entries.push({ row, column, letter });
    },
    loadLockedCells: (id) => [...grid(id).locked],
    lockCell: (id, row, column) => {
      const g = grid(id);
      if (!g.locked.some((c) => c.row === row && c.column === column)) g.locked.push({ row, column });
    },
    loadHintsUsed: (id) => grid(id).hints,
    recordHintUsed: (id) => void (grid(id).hints += 1),
    loadElapsed: (id) => grid(id).elapsed,
    saveElapsed: (id, seconds) => void (grid(id).elapsed = seconds),
    clearForPuzzle: (id) => void grids.delete(id),
  };
}
