// Registers the generated service worker and picks when a new version may replace the running one (ADR-0026).
import { Workbox } from 'workbox-window';
import { reportCaughtError } from '@/infrastructure/observability/otelTracer';

// timestamp of last chunk-mismatch reload; time-windowed per ADR-0026
const CHUNK_RELOAD_AT = 'bliss.chunk-mismatch-reload-at';

// suppression window; second error within span = infinite-reload guard (ADR-0026)
const CHUNK_RELOAD_WINDOW_MS = 10_000;

// vite:preloadError recovery — see ADR-0026 for the vanished-chunk flow
function installChunkMismatchGuard(wb: Workbox, reload: () => void): void {
  window.addEventListener('vite:preloadError', (event: Event) => {
    const last = Number(sessionStorage.getItem(CHUNK_RELOAD_AT) ?? '0');
    if (Date.now() - last < CHUNK_RELOAD_WINDOW_MS) return;
    sessionStorage.setItem(CHUNK_RELOAD_AT, String(Date.now()));
    event.preventDefault();
    void wb.update().finally(reload);
  });
}

// A tab left open on a desk hears of a deploy within this delay; a phone checks each time the app comes back.
const CHECK_EVERY_MS = 30 * 60_000;

// A grid left on screen without a touch for this long has nobody in front of it.
const LEFT_ALONE_MS = 60 * 60_000;

export interface Screen {
  /** The player has a grid under their eyes, where a reload is never discreet. */
  gridOnScreen(): boolean;
}

export interface AppUpdates {
  /** The player just moved to another screen, so a reload interrupts nothing. */
  screenChanged(): void;
  /** The screen broke, so a fixed version is worth fetching and loading at once. */
  screenCrashed(): void;
}

const NO_UPDATES: AppUpdates = { screenChanged: () => {}, screenCrashed: () => {} };

export function registerServiceWorker({ gridOnScreen }: Screen = { gridOnScreen: () => false }): AppUpdates {
  if (typeof window === 'undefined') return NO_UPDATES;
  if (!('serviceWorker' in navigator)) return NO_UPDATES;
  if (import.meta.env.DEV) return NO_UPDATES;
  // MSW registers its own worker at scope `/`; a second one would make the preview reload forever.
  if (import.meta.env.VITE_MOCK_GRID_API === 'true' || import.meta.env.VITE_MOCK_GAME_API === 'true') return NO_UPDATES;

  // Without `updateViaCache: 'none'` the browser may trust its cached /sw.js for a day and miss a deploy.
  const wb = new Workbox('/sw.js', { updateViaCache: 'none' });
  let registration: ServiceWorkerRegistration | undefined;
  let firstInstall = !navigator.serviceWorker.controller;
  let replaced = false;
  let refreshing = false;
  let touched = false;
  // The last sign of the player, a mouse that only moves included, or their last return to the app.
  let presentAt = Date.now();
  let crashed = false;
  let leaving = false;

  const reloadOnce = () => {
    if (refreshing) return;
    refreshing = true;
    window.location.reload();
  };

  // Asked again at every safe moment: a phone may freeze the page before the first request gets through.
  const switchVersion = () => {
    if (replaced) reloadOnce();
    else if (registration?.waiting) wb.messageSkipWaiting();
  };

  const switchIfSafe = () => {
    // On a reload, replacing the worker now would fail the script requests the next page is sending through it.
    if (leaving) return;
    const alone = gridOnScreen() ? Date.now() - presentAt >= LEFT_ALONE_MS : !touched;
    if (crashed || alone || document.visibilityState === 'hidden') switchVersion();
  };

  const check = () => {
    // Offline, or the site is unreachable: the next check will do.
    if (registration) wb.update().catch(() => {});
  };

  installChunkMismatchGuard(wb, reloadOnce);
  for (const type of ['pointerdown', 'keydown']) {
    window.addEventListener(type, () => {
      touched = true;
      presentAt = Date.now();
    }, { capture: true, passive: true });
  }
  for (const type of ['pointermove', 'wheel']) {
    window.addEventListener(type, () => { presentAt = Date.now(); }, { capture: true, passive: true });
  }
  // Fires before the `visibilitychange` of a page that is going away.
  window.addEventListener('pagehide', () => { leaving = true; });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      leaving = false;
      touched = false;
      presentAt = Date.now();
      check();
    }
    switchIfSafe();
  });
  setInterval(() => {
    if (document.visibilityState === 'visible') check();
    switchIfSafe();
  }, CHECK_EVERY_MS);

  wb.addEventListener('waiting', switchIfSafe);
  wb.addEventListener('controlling', () => {
    // The very first worker takes over a page that already runs its version.
    if (firstInstall) {
      firstInstall = false;
      return;
    }
    replaced = true;
    switchIfSafe();
  });

  const start = () => {
    wb.register()
      .then((registered) => {
        registration = registered;
        switchIfSafe();
      })
      .catch((err: unknown) => {
        // Non-fatal; surfaces in SigNoz so we notice sudden upticks without DevTools.
        reportCaughtError(err, 'pwa-register-failed');
      });
  };
  if (document.readyState === 'complete') start();
  else window.addEventListener('load', start, { once: true });

  return {
    screenChanged() {
      if (!gridOnScreen()) switchVersion();
    },
    screenCrashed() {
      crashed = true;
      check();
      switchVersion();
    },
  };
}
