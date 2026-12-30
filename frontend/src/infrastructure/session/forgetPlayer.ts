import { eraseDaysPlayed } from '@/infrastructure/analytics/localStorageAudience';
import { localStorageAuthored } from './localStorageAuthored';
import { localStorageHome } from './localStorageHome';
import { playedKey } from './localStoragePlayed';
import { clearSession, openPageSession, pageIsForgotten, pageSession } from './localStorageSession';
import { clearAllSoloEntriesForEverySession } from './localStorageSolo';
import { surveyAnonRatedStore } from './localStorageSurveyAnon';
import { clearTourSeen } from './localStorageTour';
import { GRID_PLACE_KEY } from './sessionStorageGridPlace';

const JOIN_CODES = 'bliss.lobbyJoinCode.';
const REPORTS = 'signalement:';

// This page is already on its way to a full load.
let leaving = false;

function clearKeys(storage: () => Storage, ...starts: ReadonlyArray<string>): void {
  try {
    const kept = storage();
    for (const key of Object.keys(kept)) if (starts.some((start) => key.startsWith(start))) kept.removeItem(key);
  } catch {
    // Storage refused: there is nothing to clear.
  }
}

/** Erases from this device everything about its player; the settings and the objection to the audience measurement stay. */
export function forgetPlayer(): void {
  leaving = true;
  // First, so that no open page can write between two of the lines below.
  clearSession();
  clearAllSoloEntriesForEverySession();
  localStorageHome.clear();
  localStorageAuthored.clear();
  clearKeys(() => localStorage, 'wordsparrow.signedInAs', REPORTS);
  surveyAnonRatedStore.clear();
  clearKeys(() => sessionStorage, JOIN_CODES, GRID_PLACE_KEY);
  clearTourSeen();
  eraseDaysPlayed();
}

/** Opens the session of this page; `reload` runs once its player was erased from another page. */
export function openPage(reload: () => void): string {
  const sessionId = openPageSession();
  const check = () => {
    if (leaving || !pageIsForgotten()) return;
    leaving = true;
    clearKeys(() => sessionStorage, JOIN_CODES, GRID_PLACE_KEY);
    // Browsers share the storage between tabs with a delay: a letter typed or a clue reported meanwhile may have landed there.
    clearKeys(() => localStorage, `bliss.solo.grid.${pageSession}.`, `bliss.solo.sync.${pageSession}`, playedKey(), REPORTS);
    reload();
  };
  globalThis.addEventListener?.('storage', check);
  // A page asleep in the background hears nothing until it is shown again.
  globalThis.document?.addEventListener('visibilitychange', check);
  globalThis.addEventListener?.('pageshow', ({ persisted }: PageTransitionEvent) => {
    if (persisted) leaving = false;
    check();
  });
  return sessionId;
}
