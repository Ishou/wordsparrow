import type { AnalyticsPort } from './index';
import { isGridFinish, isGridStart } from './productEvents';

export type PlaceStep = 'arrived' | 'started' | 'finished';

/** Counts how far someone who came by a shared link goes, once per step (ADR-0131 §5); the audience never learns the place. */
export function countPlace(analytics: AnalyticsPort, place: string | null, send: (place: string, step: PlaceStep) => void): AnalyticsPort {
  if (place === null) return analytics;
  let reached: PlaceStep = 'arrived';
  send(place, reached);
  return {
    trackEvent(category, action, name, value) {
      analytics.trackEvent(category, action, name, value);
      const next = reached === 'arrived' && isGridStart(category, action) ? 'started' : reached === 'started' && isGridFinish(category, action) ? 'finished' : null;
      if (next === null) return;
      reached = next;
      send(place, next);
    },
  };
}
