import type { SoloEntriesStore, SoloEntry, SoloLockedCell } from '@/application/solo/SoloEntriesStore';

/** A complete `SoloEntriesStore` that lives in memory. */
export function createInMemorySoloEntriesStore(): SoloEntriesStore {
  const grids = new Map<string, { entries: SoloEntry[]; locked: SoloLockedCell[]; revealed: SoloLockedCell[]; hints: number; elapsed: number }>();
  const helped = new Set<string>();
  const grid = (id: string) => {
    const found = grids.get(id) ?? { entries: [], locked: [], revealed: [], hints: 0, elapsed: 0 };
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
    loadRevealedCells: (id) => [...grid(id).revealed],
    reveal: (id, letters) => {
      const g = grid(id);
      const isGiven = (e: SoloLockedCell) => letters.some((l) => l.row === e.row && l.column === e.column);
      g.entries = [...g.entries.filter((e) => !isGiven(e)), ...letters];
      g.locked = [...g.locked.filter((e) => !isGiven(e)), ...letters];
      helped.add(id);
      g.revealed = [...g.revealed.filter((e) => !isGiven(e)), ...letters];
    },
    isHelped: (id) => helped.has(id),
    markHelped: (id) => void helped.add(id),
    loadHintsUsed: (id) => grid(id).hints,
    recordHintUsed: (id) => void (grid(id).hints += 1),
    loadElapsed: (id) => grid(id).elapsed,
    saveElapsed: (id, seconds) => void (grid(id).elapsed = seconds),
    clearForPuzzle: (id) => void grids.delete(id),
  };
}
