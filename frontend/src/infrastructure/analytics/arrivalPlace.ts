import type { PlaceStep } from '@/application/analytics';
import type { MatomoTrackerConfig } from './matomoTracker';

const PLACE = /^[a-z0-9-]{1,16}$/;
const INVITATION = 'invitation';
export const SHARED_WIN = 'partage';
const isPlace = (part: string) => part === 'de' || part.startsWith('de=');

/** Where the shared link was, read once: the address bar loses it at once, and nothing stores it (ADR-0131 §5). */
export function takeArrivalPlace(): string | null {
  const { pathname, search, hash } = window.location;
  // Cut by hand: URLSearchParams would rewrite the other parameters.
  const parts = search.slice(1).split('&');
  const taken = parts.find(isPlace);
  if (taken !== undefined) {
    const rest = parts.filter((part) => !isPlace(part)).join('&');
    window.history.replaceState(window.history.state, '', pathname + (rest && `?${rest}`) + hash);
  }
  const place = taken?.slice('de='.length) ?? '';
  if (PLACE.test(place)) return place;
  return pathname.startsWith('/join/') ? INVITATION : null;
}

/** Without matomo.js, which would tie the place to a visit. */
export function createPlaceSender(config: MatomoTrackerConfig | null, allowed: () => boolean) {
  return (place: string, step: PlaceStep): void => {
    if (!config || !allowed()) return;
    const body = new URLSearchParams({ idsite: config.siteId, rec: '1', send_image: '0', url: window.location.origin, e_c: 'place', e_a: place, e_n: step });
    // Blocked or offline, a count is only lost.
    fetch(`${config.url.replace(/\/$/, '')}/matomo.php`, { method: 'POST', mode: 'no-cors', credentials: 'omit', referrerPolicy: 'no-referrer', keepalive: true, body }).catch(() => {});
  };
}

export function readPlacesConfigFromEnv(): MatomoTrackerConfig | null {
  const url = import.meta.env.VITE_MATOMO_URL;
  const siteId = import.meta.env.VITE_MATOMO_PLACES_SITE_ID;
  return url && siteId ? { url, siteId } : null;
}
