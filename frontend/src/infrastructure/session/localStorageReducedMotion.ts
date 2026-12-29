// The player's choice about motion; index.html reads it back before the first paint. Storage failures never throw.
import type { ReducedMotionStore } from '@/application/session/ReducedMotionStore';

const KEY = 'wordsparrow.reducedMotion';

export const localStorageReducedMotion: ReducedMotionStore = {
  set: (reduced) => {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
    try {
      globalThis.localStorage?.setItem(KEY, reduced ? 'on' : 'off');
    } catch {
      // best-effort persistence
    }
  },
};
