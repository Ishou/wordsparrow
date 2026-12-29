import type { AudienceChoice } from '@/application/analytics';

const KEY = 'wordsparrow.audience';

// Where the browser refuses to store the objection, it still holds until the page is closed.
let refusedHere = false;

export function loadAudience(): boolean {
  if (refusedHere) return false;
  try {
    return globalThis.localStorage?.getItem(KEY) !== 'off';
  } catch {
    return true;
  }
}

export function saveAudience(on: boolean): void {
  refusedHere = !on;
  try {
    if (on) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, 'off');
  } catch {
    // Kept for this page only.
  }
}

export function browserRefusesAudience(): boolean {
  const asked = globalThis.navigator?.doNotTrack;
  return asked === '1' || asked === 'yes';
}

export const audienceAllowed = (): boolean => !browserRefusesAudience() && loadAudience();

/** `onRefused` ends what is already running and erases what was kept. */
export function createAudienceChoice(onRefused: () => void): AudienceChoice {
  return {
    refusedByBrowser: browserRefusesAudience(),
    load: loadAudience,
    set(on) {
      saveAudience(on);
      if (!on) onRefused();
    },
  };
}
