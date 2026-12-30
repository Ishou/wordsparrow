import type { AudienceChoice, DaysPlayedStore } from '@/application/analytics';
import { keepForPlayer } from '@/infrastructure/session/localStorageSession';

const KEY = 'wordsparrow.audience';
const DAYS_KEY = 'wordsparrow.audience.days';
const DAY = /^\d{4}-\d{2}-\d{2}$/;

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
  refusedHere = false;
  try {
    if (on) globalThis.localStorage?.removeItem(KEY);
    else globalThis.localStorage?.setItem(KEY, 'off');
  } catch {
    refusedHere = !on;
  }
}

export function browserRefusesAudience(): boolean {
  const asked = globalThis.navigator?.doNotTrack;
  return asked === '1' || asked === 'yes';
}

export const audienceAllowed = (): boolean => !browserRefusesAudience() && loadAudience();

let daysHere: readonly string[] | null = null;

export const localStorageDaysPlayed: DaysPlayedStore = {
  load() {
    if (daysHere) return daysHere;
    try {
      const stored: unknown = JSON.parse(globalThis.localStorage?.getItem(DAYS_KEY) ?? 'null');
      return Array.isArray(stored) ? stored.filter((day): day is string => typeof day === 'string' && DAY.test(day)) : [];
    } catch {
      return [];
    }
  },
  save(days) {
    daysHere = null;
    try {
      if (days.length === 0) globalThis.localStorage?.removeItem(DAYS_KEY);
      else keepForPlayer(DAYS_KEY, JSON.stringify(days));
    } catch {
      daysHere = days;
    }
  },
};

export const eraseDaysPlayed = (): void => localStorageDaysPlayed.save([]);

/** The player's own day, not the one in Greenwich. */
export function localDay(now = new Date()): string {
  return [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((part) => String(part).padStart(2, '0')).join('-');
}

/** `onRefused` ends what is already running. */
export function createAudienceChoice(onRefused: () => void): AudienceChoice {
  return {
    refusedByBrowser: browserRefusesAudience(),
    load: loadAudience,
    set(on) {
      saveAudience(on);
      if (on) return;
      eraseDaysPlayed();
      onRefused();
    },
  };
}
