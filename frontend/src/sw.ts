/// <reference lib="WebWorker" />
// Hand-authored service worker (vite-plugin-pwa injectManifest). Replaces the generateSW config so the grid-API
// runtime cache can date-scope the daily key — generateSW cannot express a `cacheKeyWillBeUsed` plugin. See ADR-0026,
// ADR-0089. Client registration + the update-prompt handshake stay in infrastructure/pwa.ts.
import { clientsClaim, type WorkboxPlugin } from 'workbox-core';
import { addPlugins, cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { dailyScopedCacheKey, isStorablePuzzleResponse } from '@/infrastructure/pwa/swCache';
import { isShellOfThisVersion } from '@/infrastructure/pwa/shellVersion';
import { navigateFallbackDenylist } from '@/infrastructure/pwa/navigationDenylist';

declare const self: ServiceWorkerGlobalScope &
  typeof globalThis & {
    __WB_MANIFEST: Array<import('workbox-precaching').PrecacheEntry | string>;
  };

const manifest = self.__WB_MANIFEST;
const versionFiles = new Set(manifest.map((entry) => new URL(typeof entry === 'string' ? entry : entry.url, self.location.href).pathname));

// A refused file fails the install, which the browser tries again later; the previous worker stays in place meanwhile.
addPlugins([
  {
    cacheWillUpdate: async ({ request, response }) => {
      if (response.status >= 400) return null;
      const isShell = new URL(request.url).pathname === '/index.html';
      return !isShell || isShellOfThisVersion(await response.clone().text(), versionFiles) ? response : null;
    },
  },
]);
precacheAndRoute(manifest);
cleanupOutdatedCaches();

registerRoute(new NavigationRoute(createHandlerBoundToURL('/index.html'), { denylist: navigateFallbackDenylist }));

// Grid API: NetworkFirst so the player gets the freshest puzzle online and the last-loaded one offline (ADR-0026).
// The two plugins close the day-rollover gap (ADR-0089): a date-scoped key rotates each UTC day, and no-store bodies
// (the cookied daily's per-user hint budget) are never persisted.
const dailyFreshness: WorkboxPlugin = {
  cacheKeyWillBeUsed: async ({ request }) => dailyScopedCacheKey(request.url, new Date()),
  cacheWillUpdate: async ({ response }) =>
    isStorablePuzzleResponse(response.status, response.headers.get('Cache-Control')) ? response : null,
};
registerRoute(
  ({ url }) => url.hostname === 'api.wordsparrow.io' && url.pathname.startsWith('/v1/puzzles/'),
  new NetworkFirst({
    cacheName: 'grid-api-puzzles',
    networkTimeoutSeconds: 5,
    plugins: [dailyFreshness, new ExpirationPlugin({ maxEntries: 64, maxAgeSeconds: 7 * 24 * 60 * 60 })],
  }),
);

// registerType: 'prompt' + skipWaiting: false — a new SW waits; pwa.ts posts SKIP_WAITING at a safe moment (ADR-0026).
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});
clientsClaim();
