// Cookieless Matomo tracker for the Bliss frontend (ADR-0025 §2 / §3).
//
// Loads `matomo.js` from the self-hosted analytics server, configures the
// CNIL audience-measurement consent-exemption posture, and exposes a small
// typed surface for page views and custom events. The companion server-side
// adapter lives in `:grid:infrastructure` / `:game:infrastructure`.
//
// Configuration is **opt-in via env vars** (`VITE_MATOMO_URL`,
// `VITE_MATOMO_SITE_ID`). Missing or empty → tracker is a no-op so dev /
// MSW preview / pre-Matomo prod work unchanged.

declare global {
  interface Window {
    // An array until matomo.js loads, then the object it puts in its place.
    _paq?: { push(call: unknown[]): unknown };
  }
}

export interface MatomoTrackerConfig {
  /** Base URL of the Matomo server, e.g. `https://analytics.wordsparrow.io`. */
  readonly url: string;
  /** Numeric site id assigned by the Matomo first-run wizard (Bliss = `1`). */
  readonly siteId: string;
}

export interface MatomoTracker {
  /** `url` is a route template such as `/join/$code`, never the address itself. */
  trackPageView(url: string, title?: string): void;
  trackEvent(category: string, action: string, name?: string, value?: number): void;
  /** Measures nothing more until the next load of the site. */
  stop(): void;
}

/** No-op fallback when env vars are missing or in non-prod environments. */
const noopTracker: MatomoTracker = {
  trackPageView() {
    /* noop */
  },
  trackEvent() {
    /* noop */
  },
  stop() {
    /* noop */
  },
};

/**
 * Returns a tracker handle for programmatic page-view + custom-event reporting.
 * `matomo.js` is configured and injected by the first call that `allowed` lets
 * through, so a player who objects never loads it (ADR-0131 §2).
 *
 * The CNIL-aligned configuration applied here (load-bearing for the consent
 * exemption per ADR-0025 §2):
 * - `disableCookies` — no client-side identifier persists.
 * - `setDoNotTrack` — honours the browser's `Do Not Track` header.
 * - `enableHeartBeatTimer(15)` — refresh the visit window every 15s of
 *   actual page activity. Doesn't introduce any persistent state; just
 *   prevents the visit being closed prematurely on long grids.
 */
export function createMatomoTracker(config: MatomoTrackerConfig | null, allowed: () => boolean = () => true): MatomoTracker {
  if (!config) return noopTracker;
  const { siteId } = config;
  if (typeof window === 'undefined') return noopTracker;
  const url = config.url.replace(/\/$/, '');

  let state: 'waiting' | 'started' | 'stopped' = 'waiting';
  const queue: unknown[][] = [];
  const push = (call: unknown[]) => { (window._paq ?? queue).push(call); };

  const start = () => {
    state = 'started';
    window._paq ??= queue;
    // Load order matters — Matomo's queued helper expects these calls before
    // the script tag is injected.
    push(['disableCookies']);
    push(['setDoNotTrack', true]);
    push(['setTrackerUrl', `${url}/matomo.php`]);
    push(['setSiteId', siteId]);
    // Without these two, matomo.js reads the address bar and the previous page by itself.
    push(['setCustomUrl', '/']);
    if (document.referrer.startsWith(`${window.location.origin}/`)) push(['setReferrerUrl', '']);
    push(['enableHeartBeatTimer', 15]);
    push(['enableLinkTracking']);

    // Defer matomo.js off the critical path; _paq buffers calls until it loads.
    const injectScript = () => {
      if (state === 'stopped' || document.querySelector(`script[data-matomo="${siteId}"]`)) return;
      const script = document.createElement('script');
      script.async = true;
      script.defer = true;
      script.src = `${url}/matomo.js`;
      script.dataset.matomo = siteId;
      document.head.appendChild(script);
    };
    const ric = (window as unknown as { requestIdleCallback?: (cb: () => void) => void })
      .requestIdleCallback;
    if (typeof ric === 'function') ric(injectScript);
    else setTimeout(injectScript, 0);
  };

  const stop = () => {
    // Never started: nothing to hold back, and the player may still change their mind.
    if (state !== 'started') return;
    state = 'stopped';
    push(['disableHeartBeatTimer']);
    // The only call that keeps matomo.js from sending the links followed; it is never given.
    push(['requireConsent']);
  };

  const measure = (...calls: unknown[][]) => {
    if (!allowed()) return stop();
    if (state === 'waiting') start();
    if (state === 'started') calls.forEach(push);
  };

  return {
    trackPageView(routeUrl, title) {
      measure(['setCustomUrl', routeUrl], ...(title ? [['setDocumentTitle', title]] : []), ['trackPageView']);
    },
    trackEvent(category, action, name, value) {
      const args: Array<unknown> = ['trackEvent', category, action];
      if (name !== undefined) args.push(name);
      if (value !== undefined) args.push(value);
      measure(args);
    },
    stop,
  };
}

/**
 * Read tracker config from Vite env vars. Returns `null` when either var is
 * missing or empty — caller wires the noop tracker in that case.
 */
export function readMatomoConfigFromEnv(): MatomoTrackerConfig | null {
  const url = import.meta.env.VITE_MATOMO_URL;
  const siteId = import.meta.env.VITE_MATOMO_SITE_ID;
  if (!url || !siteId) return null;
  return { url, siteId };
}
