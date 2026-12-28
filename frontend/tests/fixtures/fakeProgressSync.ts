import { vi } from 'vitest';
import type { GridChange, ProgressSyncService } from '@/application/progress';

/** Records what the screens ask of the sync, and lets a test announce changed grids. */
export function fakeProgressSync(sync: ProgressSyncService['sync'] = async () => {}) {
  const listeners = new Set<(changes: ReadonlyArray<GridChange>) => void>();
  const lastChangeByPuzzle = new Map<string, GridChange>();
  let revision = 0;
  return {
    setAccount: vi.fn<ProgressSyncService['setAccount']>(),
    sync: vi.fn<ProgressSyncService['sync']>(sync),
    schedulePush: vi.fn<ProgressSyncService['schedulePush']>(),
    flushPending: vi.fn<ProgressSyncService['flushPending']>(),
    subscribe: (listener: (changes: ReadonlyArray<GridChange>) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getRevision: () => revision,
    hasCaughtUp: vi.fn<ProgressSyncService['hasCaughtUp']>(() => true),
    getLastChange: (puzzleId: string) => lastChangeByPuzzle.get(puzzleId),
    announce: (changes: ReadonlyArray<GridChange> = []) => {
      revision += 1;
      for (const change of changes) lastChangeByPuzzle.set(change.puzzleId, change);
      for (const listener of listeners) listener(changes);
    },
  };
}
