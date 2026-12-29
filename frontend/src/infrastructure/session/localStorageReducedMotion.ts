// The player's wish for less motion. Storage failures degrade to the default (off), never throw.
import type { ReducedMotionStore } from '@/application/session/ReducedMotionStore';

const KEY = 'wordsparrow.reducedMotion';

export const localStorageReducedMotion: ReducedMotionStore = {
  load: () => {
    try {
      return globalThis.localStorage?.getItem(KEY) === 'on';
    } catch {
      return false;
    }
  },
  set: (enabled) => {
    // index.html does the same before the first paint.
    if (enabled) document.documentElement.dataset.motion = 'reduced';
    else delete document.documentElement.dataset.motion;
    try {
      globalThis.localStorage?.setItem(KEY, enabled ? 'on' : 'off');
    } catch {
      // best-effort persistence
    }
  },
};
