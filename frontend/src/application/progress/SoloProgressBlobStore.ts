// Whole-blob read/replace port for the sync merge layer (ADR-0075 §4).

import type { SoloStorePayload } from './SoloStorePayload';

export interface SoloProgressBlobStore {
  // The current device's full blob for one puzzle (empty payload when none); every unlocked letter carries its time.
  loadPayload(sessionId: string, puzzleId: string): SoloStorePayload;
  // Replaces the puzzle's blob wholesale (used after a merge); false when the browser refused to store it.
  replacePayload(sessionId: string, puzzleId: string, payload: SoloStorePayload): boolean;
  // All puzzle ids the device currently has local progress for.
  listPuzzleIds(sessionId: string): ReadonlyArray<string>;
}
