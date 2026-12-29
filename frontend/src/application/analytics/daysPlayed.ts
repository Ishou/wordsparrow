import type { AnalyticsPort } from './index';
import { isGridStart, trackDayPlayed } from './productEvents';

const WINDOW_DAYS = 14;
const DAY_MS = 86_400_000;

/** Days as `2026-12-29`, and nothing else (ADR-0131 §4). */
export interface DaysPlayedStore {
  load(): readonly string[];
  save(days: readonly string[]): void;
}

export interface DaysPlayedOptions {
  readonly store: DaysPlayedStore;
  readonly today: () => string;
  readonly allowed: () => boolean;
}

const recent = (days: readonly string[], today: string) =>
  days.filter((day) => {
    const age = Date.parse(today) - Date.parse(day);
    return age >= 0 && age < WINDOW_DAYS * DAY_MS;
  });

/** Adds `day_played` after the first grid started in a day; the rest passes through. */
export function countDaysPlayed(analytics: AnalyticsPort, { store, today, allowed }: DaysPlayedOptions): AnalyticsPort {
  // Browser storage never expires by itself.
  store.save(allowed() ? recent(store.load(), today()) : []);
  return {
    trackEvent(category, action, name, value) {
      analytics.trackEvent(category, action, name, value);
      if (!isGridStart(category, action) || !allowed()) return;
      const day = today();
      const days = recent(store.load(), day);
      if (days.includes(day)) return;
      store.save([...days, day]);
      trackDayPlayed(analytics, days.length + 1);
    },
  };
}
