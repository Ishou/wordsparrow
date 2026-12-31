import { applyThemePreference, loadThemePreference, refreshThemeOnReturn, saveThemePreference } from '@/infrastructure/session/localStorageTheme';
import type { ThemeStore } from '@/application/session/ThemeStore';
import { loadSoundEnabled, saveSoundEnabled } from '@/infrastructure/session/localStorageSound';
import { createVibration } from '@/infrastructure/session/localStorageVibration';
import { loadSkipFilled, saveSkipFilled } from '@/infrastructure/session/localStorageSkipFilled';
import { localStorageDisplay } from '@/infrastructure/session/localStorageDisplay';
import { localStorageReducedMotion } from '@/infrastructure/session/localStorageReducedMotion';
import { lastPlayed, rememberPlayed } from '@/infrastructure/session/localStoragePlayed';
import { sessionStorageGridPlace } from '@/infrastructure/session/sessionStorageGridPlace';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { localStorageAuthored } from '@/infrastructure/session/localStorageAuthored';
import { localStorageSignIn } from '@/infrastructure/session/localStorageSignIn';
import { createWebAudioSoundPlayer } from '@/infrastructure/session/webAudioSoundPlayer';
import type { SoundStore } from '@/application/session/SoundStore';
import type { SkipFilledStore } from '@/application/session/SkipFilledStore';
import type { SoundPlayer } from '@/application/session/SoundPlayer';
// Composition root for the Bliss frontend bundle. This file is the only
// place where the ui and infrastructure layers are wired together; it is
// excluded from the layered architecture rules in eslint.config.js.
import { StrictMode } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { authoredMakings } from '@/application';
import { countDaysPlayed, countPlace } from '@/application/analytics';
import { joinArrival } from '@/ui/home/homeMoments';
import { App } from '@/ui/App';
import { createAppRouter } from '@/ui/router';
import { leaveDismissEntry } from '@/ui/lib/useBackDismiss';
import { pageTemplate } from '@/ui/lib/pageTemplate';
import {
  createDedupedPuzzleRepository,
  createGridCorrectionClient,
  createHttpAuthClient,
  createHttpBillingClient,
  createHttpLobbyClient,
  createHttpPuzzleRepository,
  createHttpAuthoredPuzzles,
  createHttpCustomPuzzles,
  createHttpDailySolutions,
  createStaticPaperGrids,
  createHttpPuzzleSolver,
  createHttpSurveyClient,
  createHttpWordsRepository,
  createReconnectingGameClient,
  createWebSocketGameClient,
} from '@/infrastructure';
import { createHttpSessionClient } from '@/infrastructure/api/grid/HttpSessionClient';
import { AuthProvider } from '@/ui/components/auth';
import {
  createMatomoTracker,
  readMatomoConfigFromEnv,
} from '@/infrastructure/analytics/matomoTracker';
import { SHARED_WIN, createPlaceSender, readPlacesConfigFromEnv, takeArrivalPlace } from '@/infrastructure/analytics/arrivalPlace';
import { audienceAllowed, createAudienceChoice, localDay, localStorageDaysPlayed } from '@/infrastructure/analytics/localStorageAudience';
import {
  initOtelTracer,
  namePagesWith,
  readOtelConfigFromEnv,
  reportCaughtError,
} from '@/infrastructure/observability/otelTracer';
import {
  getOrCreateSessionId,
  getOrCreateSessionSecret,
  getPseudonym,
  setPseudonym,
} from '@/infrastructure/session/localStorageSession';
import {
  clearSoloEntriesForPuzzle,
  listSoloPuzzleIds,
  loadSoloSyncState,
  loadSoloElapsed,
  loadSoloLastPlayed,
  loadSoloEntries,
  loadSoloHintsUsed,
  isSoloGridHelped,
  loadSoloRevealedCells,
  markSoloGridHelped,
  revealSoloLetters,
  loadSoloLockedCells,
  loadSoloPayload,
  recordSoloHintUsed,
  replaceSoloPayload,
  saveSoloSyncState,
  watchSoloGrids,
  saveSoloElapsed,
  saveSoloLetter,
  saveSoloLockedCell,
} from '@/infrastructure/session/localStorageSolo';
import { createHttpProgressSyncClient } from '@/infrastructure/api/identity/HttpProgressSyncClient';
import { forgetPlayer, openPage } from '@/infrastructure/session/forgetPlayer';
import { surveyAnonRatedStore } from '@/infrastructure/session/localStorageSurveyAnon';
import {
  createSoloEntriesStore,
  type SoloEntriesStorage,
  type SoloEntriesStore,
} from '@/application/solo/SoloEntriesStore';
import {
  createProgressSyncService,
  createSyncingSoloEntriesStore,
  type SoloProgressBlobStore,
} from '@/application/progress';
import type { SessionClient } from '@/application/session/SessionClient';
import { registerServiceWorker } from '@/infrastructure/pwa';
import { takeEarlyPress } from '@/infrastructure/earlyPress';
import { sessionStorageLobbyJoinCodeStash } from '@/infrastructure/session/sessionStorageLobbyJoinCode';
import type { Pseudonym, SessionId } from '@/domain/game';
// v2 (ADR-0072) faces, declared inline with font-display: block — see the file header.
import '@/design-system/fonts.css';
import '@/ui/styles/index.css';
// ADR-0072 §3 — preload above-the-fold v2 faces (Fredoka + Nunito latin) to fill the block window.
import fredokaLatinUrl from '@fontsource-variable/fredoka/files/fredoka-latin-wght-normal.woff2?url';
import nunitoLatinUrl from '@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2?url';
for (const href of [fredokaLatinUrl, nunitoLatinUrl]) {
  const link = document.createElement('link');
  link.rel = 'preload';
  link.as = 'font';
  link.type = 'font/woff2';
  link.href = href;
  link.crossOrigin = 'anonymous';
  document.head.appendChild(link);
}
// Before anything that could fail: a broken version must still be able to fetch its fix.
const appUpdates = registerServiceWorker({ gridOnScreen: () => document.querySelector('[data-grid-view]') !== null });

// MSW bootstrap (ADR-0007 §5). Two independent flags pick which API
// surfaces are intercepted:
//
//   * VITE_MOCK_GRID_API  → mocks `/v1/puzzles/...` (grid backend)
//   * VITE_MOCK_GAME_API  → mocks `/v1/lobbies/...` REST and the
//                           `/v1/lobbies/:id/ws` WebSocket
//
// `.env`             — both false (production hits real backends).
// `.env.preview`     — both true  (Cloudflare Pages previews are
//                                  self-contained, no live backends).
// `.env.development` — both false (real backends on localhost). A
//                      contributor without one of the services
//                      running drops a `.env.development.local`
//                      override that flips the matching flag to
//                      `true` for an MSW fallback.
//
// Production builds set both flags false; the dynamic `import()`
// below becomes dead code under falsy literal env values, so Vite
// tree-shakes `msw/browser` and every handler out. Verified with:
//
//   pnpm build && grep -r setupWorker dist/   # → empty
//
// The promise-chained app bootstrap ensures the service worker is
// active *before* React renders, so the very first XHR from the
// router loader is intercepted (avoids a race where the initial
// fetch slips through to the real API host).
async function enableMocks(): Promise<void> {
  const mockGrid = import.meta.env.VITE_MOCK_GRID_API === 'true';
  const mockGame = import.meta.env.VITE_MOCK_GAME_API === 'true';
  const mockSurvey = import.meta.env.VITE_MOCK_SURVEY_API === 'true';
  if (!mockGrid && !mockGame && !mockSurvey) return;
  const mod = await import('@/infrastructure/mocks/browser');
  const handlersMod = await import('@/infrastructure/mocks/handlers');
  const handlers = [
    ...(mockGrid ? handlersMod.gridApiHandlers : []),
    ...(mockGame ? handlersMod.gameApiHandlers : []),
    ...(mockSurvey ? handlersMod.surveyApiHandlers : []),
  ];
  const worker = mod.createWorker(handlers);
  await worker.start({
    serviceWorker: { url: '/mockServiceWorker.js' },
    onUnhandledRequest: 'bypass',
  });
  // Expose the worker + the `http`/`HttpResponse` helpers on
  // `globalThis.__msw__` so e2e specs can call `worker.use(...)` to
  // override a single handler per test. This is the only way to swap a
  // response when MSW's service worker is intercepting: Playwright's
  // `page.route` is bypassed by the SW fetch handler. Guarded by the
  // same mock flags above, so production builds (both flags false)
  // tree-shake this branch out alongside the rest of `enableMocks()`.
  // The handle is intentionally namespaced with `__` to flag it as a
  // test seam; nothing in `src/` reads it.
  const mswMod = await import('msw');
  const w = globalThis as unknown as {
    __msw__?: {
      worker: typeof worker;
      http: typeof mswMod.http;
      HttpResponse: typeof mswMod.HttpResponse;
    };
    __mswReady__?: Promise<void>;
  };
  w.__msw__ = { worker, http: mswMod.http, HttpResponse: mswMod.HttpResponse };
  // If an e2e spec (via `page.addInitScript`) seeded a deferred
  // `__mswReady__` promise, await it so per-test `worker.use(...)`
  // handlers are registered before the router's loaders fire their
  // first fetch. Resolves immediately when no test is wiring this up.
  if (w.__mswReady__) {
    await w.__mswReady__;
  }
}

// Before the tracer and the router, so that neither ever reads the place in the address.
const arrivalPlace = takeArrivalPlace();

// Initialise OTel before the first fetch so the FetchInstrumentation can
// patch the global. Noop when VITE_OTEL_OTLP_ENDPOINT is unset
// (dev / preview / pre-PR-F.2 prod). ADR-0033.
initOtelTracer(readOtelConfigFromEnv());

const container = document.getElementById('root');
if (!container) {
  throw new Error('Root container #root not found in index.html');
}

enableMocks()
  .catch((err: unknown) => {
    // Dev/preview only; tree-shaken away in production builds.
    console.error('[MSW] worker failed to start, continuing without mock:', err);
  })
  .then(leaveDismissEntry)
  .then(() => {
    const gridApiBaseUrl = import.meta.env.VITE_GRID_API_URL;
    const puzzleRepository = createDedupedPuzzleRepository(
      createHttpPuzzleRepository({ baseUrl: gridApiBaseUrl }),
    );
    // ADR-0089: prime the daily fetch pre-mount; loaders join the in-flight promise. Post-MSW-start so previews stay mocked.
    void puzzleRepository.fetchDaily().catch(() => {});
    // Session id is retained for multiplayer presence; grid-api hints authenticate via cookie.
    const sessionId = openPage(() => window.location.reload());
    const puzzleSolver = createHttpPuzzleSolver({
      baseUrl: gridApiBaseUrl,
    });
    const customPuzzles = createHttpCustomPuzzles({ baseUrl: gridApiBaseUrl });
    const dailySolutions = createHttpDailySolutions({ baseUrl: gridApiBaseUrl });
    const paperGrids = createStaticPaperGrids();
    const authoredPuzzles = createHttpAuthoredPuzzles({ baseUrl: gridApiBaseUrl });
    const wordsRepository = createHttpWordsRepository({
      baseUrl: gridApiBaseUrl,
    });
    // Compose the full SessionClient: the HTTP adapter covers eraseSession
    // while the localStorage helpers cover getSessionId/clearLocalSession.
    // This is the only place allowed to import both; ui/ components receive
    // the composed port through router context (ADR-0002 §7).
    //
    // The HTTP adapter fans the erasure call out to BOTH grid-api and
    // game-api so the RGPD "Effacer mes données" surface covers the
    // multiplayer cascade (ADR-0039) in addition to grid hints. When
    // multiplayer is disabled the game-api base URL is left undefined and
    // the adapter degrades to a grid-only call.
    const multiplayerForErase = import.meta.env.VITE_FEATURE_MULTIPLAYER === 'true';
    const sessionClient: SessionClient = {
      ...createHttpSessionClient({
        gridBaseUrl: gridApiBaseUrl,
        gameBaseUrl: multiplayerForErase ? import.meta.env.VITE_GAME_API_BASE_URL : undefined,
        getSessionSecret: getOrCreateSessionSecret,
      }),
      getSessionId: getOrCreateSessionId,
      clearLocalSession: forgetPlayer,
    };

    // Lazy session-id binding makes session rotation (RGPD erase → reseed) transparent to ui/.
    const soloEntriesStorage: SoloEntriesStorage = {
      loadEntries: loadSoloEntries,
      saveLetter: (sessionId, puzzleId, ...letter) => {
        saveSoloLetter(sessionId, puzzleId, ...letter);
        rememberPlayed(puzzleId);
      },
      loadLocked: loadSoloLockedCells,
      lockCell: saveSoloLockedCell,
      loadRevealed: loadSoloRevealedCells,
      reveal: (sessionId, puzzleId, letters) => {
        revealSoloLetters(sessionId, puzzleId, letters);
        rememberPlayed(puzzleId);
      },
      isHelped: isSoloGridHelped,
      markHelped: markSoloGridHelped,
      loadHintsUsed: loadSoloHintsUsed,
      recordHintUsed: recordSoloHintUsed,
      loadElapsed: loadSoloElapsed,
      saveElapsed: saveSoloElapsed,
      clearForPuzzle: clearSoloEntriesForPuzzle,
      loadLastPlayed: (sessionId, puzzleId) => Math.max(loadSoloLastPlayed(sessionId, puzzleId) ?? 0, lastPlayed(puzzleId) ?? 0) || null,
      hasAnyProgress: (id) => listSoloPuzzleIds(id).length > 0,
    };
    const localSoloEntriesStore: SoloEntriesStore = createSoloEntriesStore({
      getSessionId: getOrCreateSessionId,
      storage: soloEntriesStorage,
    });

    // Theme preference (ADR-0088). Same indirection rationale — Réglages consumes the port.
    const themeStore: ThemeStore = {
      load: loadThemePreference,
      set: (pref) => {
        saveThemePreference(pref);
        applyThemePreference(pref);
      },
    };

    // Grid sound effects (on by default), same port indirection as the theme preference; the player self-gates on the store.
    const soundStore: SoundStore = { load: loadSoundEnabled, set: saveSoundEnabled };
    const soundPlayer: SoundPlayer = createWebAudioSoundPlayer(loadSoundEnabled);

    // Skip-filled-cells preference (on by default); same port indirection as the theme preference.
    const skipFilledStore: SkipFilledStore = { load: loadSkipFilled, set: saveSkipFilled };

    // Cookieless Matomo tracker (ADR-0025). No-op when env vars are unset
    // (local dev / preview / pre-Matomo prod).
    const matomo = readMatomoConfigFromEnv();
    const tracker = createMatomoTracker(matomo, audienceAllowed);
    const audienceChoice = createAudienceChoice(() => tracker.stop());
    // ADR-0018 §10 — multiplayer ships dark. The lobby route, its
    // adapters, and the session accessor are only instantiated when
    // the runtime flag is on. Production flips this to `'true'` after
    // the game-api Helm chart is live and the smoke tests pass; the
    // flag expires no later than 2026-08-02 per .env.
    // Identity-api adapter. Defaults to the production host so the
    // bundle works even if the env var is unset; preview / dev override
    // via .env.preview / .env.development.local.
    const identityApiBaseUrl =
      import.meta.env.VITE_IDENTITY_API_BASE_URL ?? 'https://auth.wordsparrow.io';
    const authClient = createHttpAuthClient({ baseUrl: identityApiBaseUrl });

    // Cross-device solo-progress sync side-channel (ADR-0075).
    const soloProgressBlobStore: SoloProgressBlobStore = {
      loadPayload: loadSoloPayload,
      replacePayload: replaceSoloPayload,
      listPuzzleIds: listSoloPuzzleIds,
    };
    const progressSyncService = createProgressSyncService({
      client: createHttpProgressSyncClient({ baseUrl: identityApiBaseUrl }),
      blobStore: soloProgressBlobStore,
      getSessionId: getOrCreateSessionId,
      stateStore: { load: loadSoloSyncState, save: saveSoloSyncState },
      watchOtherTabs: (listener) => watchSoloGrids(getOrCreateSessionId, listener),
    });
    const soloEntriesStore: SoloEntriesStore = createSyncingSoloEntriesStore(
      localSoloEntriesStore,
      (puzzleId) => progressSyncService.schedulePush(puzzleId),
    );

    const multiplayer = import.meta.env.VITE_FEATURE_MULTIPLAYER === 'true';
    // Survey-api adapter (ADR-0056).
    const surveyApiBaseUrl =
      import.meta.env.VITE_SURVEY_API_BASE_URL ?? 'https://survey.wordsparrow.io';
    const surveyClient = createHttpSurveyClient({ baseUrl: surveyApiBaseUrl });
    // Grid corrections adapter (ADR-0108); same grid host as the puzzle endpoints.
    const correctionClient = createGridCorrectionClient({ baseUrl: gridApiBaseUrl });
    // Billing-api adapter (ADR-0078). Same default-to-prod-host idiom as identity/survey.
    const billingApiBaseUrl =
      import.meta.env.VITE_BILLING_API_BASE_URL ?? 'https://billing.wordsparrow.io';
    const billingClient = createHttpBillingClient({ baseUrl: billingApiBaseUrl });
    // Analytics port (ADR-0025).
    const places = readPlacesConfigFromEnv();
    const audience = countDaysPlayed(tracker, { store: localStorageDaysPlayed, today: localDay, allowed: () => matomo !== null && audienceAllowed() });
    const analytics = countPlace(audience, arrivalPlace, createPlaceSender(places, audienceAllowed));
    const baseContext = { gridPlaces: sessionStorageGridPlace, authoredPuzzles, authoredDrafts: localStorageAuthored, authoredMakings: authoredMakings({ puzzles: authoredPuzzles, drafts: localStorageAuthored, analytics }), authClient, getPseudonym, surveyClient, correctionClient, surveyAnonStore: surveyAnonRatedStore, analytics, audienceChoice, winSharePlace: places ? SHARED_WIN : undefined, progressSyncService, homeMemory: localStorageHome, billingClient, themeStore, soundStore, skipFilledStore, reducedMotionStore: localStorageReducedMotion, displayStore: localStorageDisplay, vibration: createVibration(), soundPlayer };
    const context = multiplayer
      ? (() => {
          const gameApiBaseUrl = import.meta.env.VITE_GAME_API_BASE_URL;
          const lobbyClient = createHttpLobbyClient({
            baseUrl: gameApiBaseUrl,
            getSessionSecret: getOrCreateSessionSecret,
          });
          // WebSocket URL derives from the same host: swap http(s) for
          // ws(s) so a single env var configures both adapters.
          const wsBaseUrl = gameApiBaseUrl.replace(/^http/, 'ws');
          // Backoff-driven reconnect wrapper over the bare WS adapter — same `GameClient` port, retried indefinitely while the tab is open.
          const gameClient = createReconnectingGameClient({
            inner: createWebSocketGameClient({ wsBaseUrl, getSessionSecret: getOrCreateSessionSecret }),
            // A JVM restart outlasts any finite budget; the delay cap (10 s ± jitter) bounds server load.
            maxAttempts: Number.POSITIVE_INFINITY,
          });
          // `getSession` is a thin closure over the localStorage helpers
          // so routes don't pull `infrastructure/` into `ui/` directly.
          // Branding is asserted at this single seam. `setPersistedPseudonym`
          // is the write-side counterpart used by the lobby route's
          // `onRename` callback so a chosen pseudonym survives reload.
          const getSession = () => ({
            sessionId: sessionId as SessionId,
            pseudonym: getPseudonym() as Pseudonym,
          });
          const setPersistedPseudonym = (pseudonym: Pseudonym) => {
            setPseudonym(pseudonym);
          };
          return {
            ...baseContext,
            puzzleRepository,
            puzzleSolver,
            customPuzzles,
            dailySolutions,
            paperGrids,
            wordsRepository,
            sessionClient,
            soloEntriesStore,
            lobbyClient,
            gameClient,
            getSession,
            setPseudonym: setPersistedPseudonym,
            lobbyJoinCodeStash: sessionStorageLobbyJoinCodeStash,
          };
        })()
      : { ...baseContext, puzzleRepository, puzzleSolver, customPuzzles, dailySolutions, paperGrids, wordsRepository, sessionClient, soloEntriesStore };
    const emailAuth = import.meta.env.VITE_FEATURE_EMAIL_AUTH === 'true';
    const router = createAppRouter({ context, multiplayer, emailAuth });
    namePagesWith((pathname) => pageTemplate(router, pathname));

    // Only the first screen of a page may be one the player was already on.
    router.subscribe('onBeforeNavigate', ({ fromLocation, hrefChanged }) => {
      if (fromLocation && hrefChanged) sessionStorageGridPlace.forget();
    });

    // `onResolved` fires once a navigation completes, the first page included.
    router.subscribe('onResolved', (event) => {
      tracker.trackPageView(pageTemplate(router, event.toLocation.pathname), document.title || undefined);
      if (event.fromLocation && event.pathChanged) {
        applyThemePreference(loadThemePreference());
        appUpdates.screenChanged();
      }
    });

    // On sign-in: rebind lobby seats only; solo progress reconciles via the sync engine's setAccount/sync (ADR-0126 §4).
    const rebindLobby =
      multiplayer && 'lobbyClient' in context
        ? (anonSessionId: string) =>
            context.lobbyClient.rebindLobbySessions(anonSessionId as SessionId)
        : undefined;
    const onAuthed = rebindLobby
      ? async (anonSessionId: string) => {
          await rebindLobby(anonSessionId);
        }
      : undefined;

    // ADR-0088: re-assert the pre-paint theme (covers SPA-restored sessions).
    applyThemePreference(loadThemePreference());
    refreshThemeOnReturn();

    // onCaughtError only: onUncaughtError would double-emit via the window.error handler.
    const mount = () => {
      const root = createRoot(container, {
        onCaughtError: (error, errorInfo) => {
          if (import.meta.env.DEV) {
            // dev-only: React's default console.error firehose.
            console.error('Caught error:', error, errorInfo);
          }
          reportCaughtError(error, 'react-caught');
          appUpdates.screenCrashed();
        },
      });
      const repeatEarlyPress = takeEarlyPress(container);
      joinArrival();
      // At once: a press between the two would reach neither the old page nor the new one.
      flushSync(() => root.render(
        <StrictMode>
          <AuthProvider
            authClient={authClient}
            getPseudonym={getPseudonym}
            getLocalSessionId={getOrCreateSessionId}
            onAuthed={onAuthed}
            progressSyncService={progressSyncService}
            signInMemory={localStorageSignIn}
          >
            <App router={router} onReady={repeatEarlyPress} />
          </AuthProvider>
        </StrictMode>,
      ));
    };

    // The prerender bakes Ark dialog/menu portals at body level; createRoot only owns #root, so they survive as inert, duplicate-id overlays whose aria-controls shadow the real React portals and swallow menu/dialog clicks. Drop them before mounting.
    document.querySelectorAll('[data-scope]').forEach((el) => {
      if (!container.contains(el)) el.remove();
    });

    // ADR-0072 §3 — gate paint on the UI font (Nunito) only, 800ms cap; Fredoka wordmark swaps in.
    if (typeof document !== 'undefined' && typeof document.fonts?.load === 'function') {
      const ready = document.fonts
        .load('1em "Nunito Variable"')
        .then(() => undefined)
        .catch(() => undefined);
      const cap = new Promise<void>((resolve) => setTimeout(resolve, 800));
      void Promise.race([ready, cap]).then(mount);
    } else {
      mount();
    }
  });
