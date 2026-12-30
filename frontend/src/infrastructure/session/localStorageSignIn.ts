import type { SignInMemory } from '@/application/session/SignInMemory';
import { keepForPlayer } from './localStorageSession';
import { sessionStorageGridPlace } from './sessionStorageGridPlace';

const KEY = 'wordsparrow.signedInAs';

export const localStorageSignIn: SignInMemory = {
  load() {
    try {
      const kept = globalThis.localStorage?.getItem(KEY);
      return kept == null ? undefined : kept === '' ? null : kept;
    } catch {
      return undefined;
    }
  },
  remember(displayName) {
    if (displayName === null && localStorageSignIn.load()) sessionStorageGridPlace.forget();
    try {
      keepForPlayer(KEY, displayName ?? '');
    } catch {
      // Without storage, the page waits for the server as it did before.
    }
  },
};
