# ADR-0026: PWA Offline Cache — vite-plugin-pwa + Workbox

## Status

Accepted

## Context

ADR-0002 §5 commits Bliss to shipping as a Progressive Web App: installable on
iOS, Android, and desktop, with offline-capable service-worker caching for
puzzles and assets. The v1 codebase had a stub `frontend/public/sw.js` that
registered an empty install/activate cycle — enough for DevTools to light up
"installable", but leaving the page hanging the moment the network dropped.

Two dependencies and a build-system integration are needed to fulfil the
ADR-0002 commitment:

- **A service-worker generator** that produces a precache manifest from the
  Vite build's emitted asset graph, so the cached shell stays coherent with
  hashed filenames across builds.
- **A runtime-caching strategy** for the Grid API (`/v1/puzzles/*`) that
  serves the last-loaded puzzle when the device goes offline.
- **A client-side registration helper** that handles the `autoUpdate` lifecycle
  (swap in a new SW as soon as it is precached, no user prompt) without
  cluttering the application layer.

Options considered:

| Option | Notes |
|---|---|
| Hand-rolled SW (`public/sw.js` authored manually) | Full control, but precache manifest must be maintained by hand or via a separate Workbox CLI step outside Vite's pipeline. Fragile: asset hashes change every build. |
| `vite-plugin-pwa` + Workbox | Generates `sw.js` from the build's emitted asset list. First-class Vite plugin; no separate build step. Workbox is the industry-standard SW abstraction (used by Angular, CRA, Next.js). |
| `workbox-build` as a post-build script | Achieves the same result but requires a custom glue script and runs outside Vite's lifecycle, making it harder to test and more error-prone. |

`vite-plugin-pwa` is the only option that integrates cleanly into the existing
Vite pipeline and generates a correct precache manifest without a manual step.

An additional conflict exists in preview deployments: MSW registers its own
service worker at scope `/` to replay OpenAPI example fixtures. A workbox SW
registered at the same scope would win (last registration wins) and suppress
MSW, breaking preview contract-conformance. A guard in `pwa.ts` detects
`VITE_USE_MOCK_API=true` and skips registration entirely in that environment.

## Decision

Add `vite-plugin-pwa` and `workbox-window` as production dependencies.

Configure `VitePWA` in `vite.config.ts` with:

- `registerType: 'autoUpdate'` — new precache manifests activate on next
  page load without a user prompt, consistent with the app's silent-update UX
  and the fact that puzzle content does not carry unsaved local state.
- `injectRegister: false` — registration is handled explicitly in
  `infrastructure/pwa.ts` via `workbox-window`, giving the application layer
  control over the timing and guard logic.
- `manifest: false` — the existing `manifest.webmanifest` committed under
  `public/` is the single source of truth; the plugin must not generate a
  competing one.
- Precache glob: `**/*.{js,css,html,svg,png,woff2,webmanifest}` — captures
  the full app shell including fonts and icons.
- `navigateFallback: '/index.html'` with `/^\/v1\//` in
  `navigateFallbackDenylist` — SPA navigation works offline; API paths are
  never intercepted by the navigation fallback.
- `cleanupOutdatedCaches: true` — stale precaches from previous builds are
  deleted automatically.

Runtime caching for the Grid API:

```
urlPattern: hostname === 'api.wordsparrow.io' && pathname.startsWith('/v1/puzzles/')
handler:    NetworkFirst
cacheName:  grid-api-puzzles
networkTimeoutSeconds: 5
maxEntries: 32
maxAgeSeconds: 604 800  (1 week)
cacheableResponse: { statuses: [0, 200] }
```

Rationale for each parameter:

- **NetworkFirst** (not CacheFirst): puzzle content may be updated server-side
  (corrections, daily rotation). The player always gets the freshest puzzle
  when online; the offline copy is a fallback, not the primary path.
- **5 s network timeout**: a flaky mobile connection should revert to the
  cached puzzle quickly rather than spinning indefinitely. 5 s is long enough
  to succeed on a slow but functional connection and short enough to feel
  intentional on a dead one.
- **32 entries**: one entry per unique puzzle URL. A player who visits 32
  distinct puzzles before going offline has all of them available; older
  entries are evicted. This bounds cache growth without meaningful UX impact.
- **1-week TTL**: well under any realistic puzzle-content rotation cycle.
  Ensures the cache self-heals even if a player never clears storage manually.
- **`statuses: [0, 200]`**: status 0 covers opaque responses from cross-origin
  fetches; including it means the offline copy is usable even if the initial
  cache fill happened via a navigation fetch rather than an XHR.

The stub `frontend/public/sw.js` is deleted; `vite build` generates the real
one at the same path.

`infrastructure/pwa.ts` wraps registration with three guards:
1. Skip on non-browser environments (SSR / test).
2. Skip if the browser has no `serviceWorker` support.
3. Skip in dev (`import.meta.env.DEV`) so HMR is not shadowed.
4. Skip when `VITE_USE_MOCK_API=true` (preview/MSW mode) to avoid overriding
   MSW's SW at scope `/`.

## Amendment (2026-06-29): user-prompted update, not auto-reload

The original decision used `registerType: 'autoUpdate'` with
`skipWaiting: true` / `clientsClaim: true`: a freshly precached SW took
over and `pwa.ts` reloaded the visible tab. In practice this interrupts
a player mid-solve — the page refreshes from under them the moment a
deploy lands.

The reload-on-update UX is changed to **user-prompted update**:

- `vite.config.ts`: `registerType: 'prompt'` and `skipWaiting: false`
  (`clientsClaim: true` kept) — a new SW now **waits** instead of
  taking over.
- `pwa.ts`: on workbox's `waiting` event (and on an already-waiting SW
  at register time), invoke an `onUpdateAvailable(apply)` callback. The
  composition root (`main.tsx`) passes a callback that surfaces a small
  dismissible "Nouvelle version disponible" banner (`UpdatePrompt`). The
  banner's "Mettre à jour" action runs `apply`, which calls
  `wb.messageSkipWaiting()`; the single `controlling` listener then
  reloads **once**, guarded by a `userAccepted` flag so a background
  `controlling` (another tab updating) never reloads this tab
  unprompted. Dismiss (✕) hides the banner for the session; it
  re-appears on the next `waiting` or a later load while still stale.

The `vite:preloadError` vanished-chunk recovery reload and the
`updateViaCache: 'none'` registration are unchanged — that crash-
recovery path is separate from the update path and still reloads
automatically on a chunk mismatch.

## Amendment (2026-07-11): injectManifest — hand-authored service worker

The runtime cache is switched from `generateSW` to `injectManifest`
(`strategies: 'injectManifest'`, `srcDir: 'src'`, `filename: 'sw.ts'` →
`dist/sw.js`). The trigger was a stale-daily bug: on the date-less "today"
request (`/v1/puzzles/daily`, ADR-0089 §3), the `NetworkFirst` cache key is
day-stable, so any cache fallback (5 s timeout, offline, flaky link) replayed
the *previous* day's grid until a hard refresh bypassed the SW. `generateSW`
serialises its config to a string and cannot express a `cacheKeyWillBeUsed`
plugin, so the key could not be date-scoped there.

`src/sw.ts` now owns what the `workbox: {}` block used to generate — precache
(`precacheAndRoute(self.__WB_MANIFEST)` + `cleanupOutdatedCaches()`), the
navigation fallback and its denylist, the prompt-mode `SKIP_WAITING` handshake
(`skipWaiting: false` + `clientsClaim()`), and the grid-API `NetworkFirst`.
Two plugins close the freshness gap (see ADR-0089's 2026-07-11 amendment): a
`cacheKeyWillBeUsed` that appends the UTC day to the date-less daily key, and a
`cacheWillUpdate` that drops `no-store` bodies. `pwa.ts` is unchanged — it still
registers `/sw.js`. The `workbox-*` runtime packages become explicit
devDependencies (same v7 family already pulled in by `workbox-build`); `sw.ts`
type-checks under a dedicated `tsconfig.sw.json` (`lib: WebWorker`).

## Amendment (2026-07-16): transparent update while hidden — supersedes the prompt

The 2026-06-29 prompt (a dismissible "Nouvelle version disponible" banner)
is removed. A running SPA's already-executing bundle can't be hot-swapped in
production — HMR is dev-only, and dynamic-importing the new chunks would load a
second copy of React/singletons — so applying a new version always needs one
reload. The prompt made that reload explicit; the goal now is to make it
**unnoticeable** rather than avoidable.

The new SW still **waits** (`skipWaiting: false`, `clientsClaim: true`,
`registerType: 'prompt'` and `src/sw.ts` unchanged). `pwa.ts` no longer surfaces
a callback/banner; instead it swaps the update in **only while the tab is
hidden**:

- On workbox's `waiting` event (or an already-waiting SW at register time), if
  `document.visibilityState === 'hidden'` it posts `SKIP_WAITING` immediately;
  otherwise it arms a one-shot `visibilitychange`/`pagehide` handler and posts
  `SKIP_WAITING` the moment the tab goes hidden. The `controlling` listener then
  reloads **once**, guarded by a `skipWaitingSent` flag so the initial-install
  `controlling` and a background tab's activation never reload this tab.
- Net effect: the reload happens after the player switches away, closes, or
  reopens the app — they return to the new version having never seen a refresh.
  "On open" (desktop tab or installed PWA launch) is satisfied because the prior
  session's hide already applied the swap. localStorage keeps puzzle state
  across the reload, unchanged.

`UpdatePrompt.tsx` and the `v2.update.*` copy are deleted. The
`vite:preloadError` vanished-chunk recovery and `updateViaCache: 'none'` are
unchanged — that crash-recovery reload is separate and still immediate.

## Amendment (2026-12-26): look on return, switch at any safe moment

Two gaps left installed apps on an old version. The app only looked for a new
version when the page loaded, and a phone brings the app back from the
background without loading it. The switch was asked for once, when the app was
hidden, which is when a phone may freeze the page before the request gets
through.

- **Looking:** at launch, each time the app comes back on screen, and every 30
  minutes while it stays there.
- **Switching:** at any moment when a reload interrupts nothing: before the first
  touch after a launch or a return, on a move to another screen, or while hidden.
  Each such moment asks again until the switch has happened.
- **Never** during play: a player who has touched the screen keeps their version
  until one of those moments.
- **Never** while the page itself is going away (reload, navigation, close): the
  next page would lose the script requests it is sending through the replaced
  worker and stay on its static loading screen. That next page switches instead.
- **After a crash:** the app looks and switches at once. Registration also runs
  before the app starts, so a version that fails to start can still fetch its fix.
- Link preview images (`og-*.png`) leave the precache. The app never shows them.

A forced "minimum version" sent by the server was considered and left out: a
session in one grid is short, and leaving it is already a safe moment.

## Amendment (2026-12-30): never in front of a grid

"Before the first touch after a return" is also the moment a player looks at the
grid they have just come back to. A reload there is seen: the page goes blank,
then comes back.

- **With a grid on screen**, the switch waits until the page is hidden, or for a
  change of screen that leaves the grid; one that opens a grid waits too. The
  first touch no longer matters there. Elsewhere nothing changes.
- **The countdown of a race** counts as a grid on screen.
- **A crash and a missing file** still reload at once.
- **No version waits for ever.** Each time the page is hidden asks again, so a
  phone that froze the page halfway finishes the next time. A grid nobody has
  touched for an hour, on a screen that never sleeps, counts as left. A mouse that
  moves and a wheel are touches here, and the hour starts again at each return to
  the app.

### The place in the grid survives a load

Any load of the page on the same grid (ours, F5, a phone that had closed the tab)
opens on the same cell, direction, view and scroll, from the first frame.

- **Kept in `sessionStorage`** (`wordsparrow.gridPlace`) when the page is hidden or
  goes away: one place at most, for this tab, with no letter in it.
- **No time limit.** It lasts as long as the tab: a page the phone closed then
  behaves like one it kept.
- **For the first screen of a page only.** Moving to another screen forgets it, so
  a grid opened from the home still opens on the last word written. So do
  finishing or restarting the grid, signing out and erasing one's data. A round of
  a shared game has its own place, even on the same grid.
- **Another size of window** keeps the middle of the grid and the scale, within
  the bounds of the grid, and the cell in hand in view if it was.

## Amendment (2026-12-28): pages survive a deploy that is still spreading

Each deploy replaces every hashed file (ADR-0090). While it reaches Cloudflare's
servers, a page and its files can come from two versions: old page and new
server, or new page and old server. The missing file is a 404. The
`vite:preloadError` recovery lives in the app, so it cannot help when the main
stylesheet or the entry script is the missing file.

- **An inline script in `index.html`** listens for those two failures and
  reloads after 0.5, 1, 2, 3 then 4 seconds. Without its stylesheet the page is
  replaced by a plain sky and "Un instant…"; without its script it stays visible.
- **It always ends.** After 5 reloads or 30 seconds the page is shown as it is.
  The count is kept in `window.name`, which survives a reload even where storage
  is blocked. Offline, nothing reloads until the network is back.
- **The service worker refuses an `index.html` from another version.** Stored, it
  would name files that no longer exist, on every visit until the next deploy.
  The install fails, and the browser tries again at the next check.
- `tests/asset-recovery-output.test.ts` checks this on each build.

Considered:

- **Reloading alone.** A page can still show bare when the files stay missing for
  longer than the reloads last, or for a tab opened before the deploy. Main deploys
  therefore also go out in two steps and keep the replaced files (ADR-0090, amendment
  "a deploy never takes files away from a page"). Nothing tells when the first step
  has fully spread, so these reloads remain for the servers that are later than that.
- **Put the CSS in the HTML.** Repeats it in every page and leaves the entry script
  uncovered.

## Consequences

### Easier

- Offline play is fully functional: the app shell loads from the precache and
  the last-fetched puzzle is served from the runtime cache.
- The precache manifest is automatically correct across builds — no manual
  maintenance, no stale-asset risk from hashed filenames.
- Players are upgraded without doing anything (see the 2026-12-26 amendment),
  and the update never interrupts a solve.
- MSW preview deployments are unaffected: the guard in `pwa.ts` prevents the
  workbox SW from competing with MSW at scope `/`.

### Harder

- The precache manifest is generated at build time and tied to each specific
  production build. A rollback must re-deploy the previous build artifact,
  not just revert a file — already the case under the manifesto's immutable
  deployment model.
- A player who stays in one grid without leaving the app keeps the old version
  until they do.
- Two new packages enter the dependency tree. `workbox-*` is maintained by
  Google and is a transitive dependency of many major frameworks; the supply
  chain risk is low. `vite-plugin-pwa` is a single-maintainer library;
  security scanning (already in CI per the manifesto) provides the ongoing
  gate.

### Different

- `public/sw.js` is no longer a source file — it is a build artifact.
  Developers must run `vite build` (or inspect the preview server) to see the
  actual service-worker output; the source of truth is `vite.config.ts`.
