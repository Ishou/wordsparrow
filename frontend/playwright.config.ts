import { defineConfig, devices } from '@playwright/test';

// Playwright configuration for end-to-end tests under `frontend/e2e/`.
//
// Tests run against `vite --mode preview`, which loads `.env.preview`
// (`VITE_MOCK_GRID_API=true` + `VITE_MOCK_GAME_API=true`). MSW
// intercepts every Grid + Game REST/WS call, so the suite needs no
// live API and never touches production — per ADR-0007 §5.
//
// `E2E_BUILT_SITE=1` runs the same tests on `dist/`, served by the asset
// server production uses: build it first with `pnpm build:preview`.
//
// `frontend/e2e/` is intentionally separate from `frontend/tests/`
// (vitest) to keep the runners' globs disjoint. eslint-plugin-boundaries
// only scans `src/**`, so e2e tests don't trip the layer rules.
const builtSite = Boolean(process.env.E2E_BUILT_SITE);
const TWO_ENGINES = '**/grid-clue-cross-engine-parity.spec.ts';
// A call the mocks do not answer has to fail here instead of reaching production.
const NO_PRODUCTION = { launchOptions: { args: ['--host-resolver-rules=MAP *.wordsparrow.io ~NOTFOUND'] } };

export default defineConfig({
  testDir: './e2e',
  testIgnore: TWO_ENGINES,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 3,
  reporter: [['list']],
  use: {
    // 5174, not 5173: `make dev` runs `pnpm dev` on 5173 with
    // `.env.development` (real Grid API on localhost:7777). If e2e
    // shared that port via Playwright's `reuseExistingServer`, tests
    // would silently hit the real backend (random puzzles, no MSW
    // interception) and fail in confusing ways. A dedicated preview
    // port lets `make dev` and `pnpm e2e` coexist on the same machine.
    baseURL: 'http://localhost:5174',
    // The site turns dark at 22:00; a fixed ambience keeps colour checks independent of the hour CI runs at.
    storageState: { cookies: [], origins: [{ origin: 'http://localhost:5174', localStorage: [{ name: 'wordsparrow.theme', value: 'apresMidi' }] }] },
    screenshot: 'only-on-failure',
  },
  // Browser/device matrix:
  //   chromium  — desktop Chrome on the developer machine (default)
  //   pixel-7   — Chromium + Android UA, viewport, and touch defaults.
  //               Catches the mobile-Chrome rendering path; does NOT
  //               reproduce real-Android IME / soft-keyboard composition
  //               (no Playwright engine does — that's a real-device gap).
  //   iphone-14 — WebKit + iOS UA, viewport, and touch defaults.
  //               Catches Safari iOS rendering and pointer-events branches;
  //               same IME caveat as pixel-7.
  //   engines   — compares Chromium with WebKit, so it needs both.
  // CI runs `chromium` only (frontend-e2e.yml); the others run by hand,
  // e.g. `pnpm e2e --project=iphone-14`, and WebKit has to be installed.
  projects: [
    { name: 'chromium',  use: { ...devices['Desktop Chrome'], ...NO_PRODUCTION } },
    { name: 'pixel-7',   use: { ...devices['Pixel 7'], ...NO_PRODUCTION } },
    { name: 'iphone-14', use: { ...devices['iPhone 14'] } },
    { name: 'engines', testMatch: TWO_ENGINES, testIgnore: [] },
  ],
  webServer: {
    command: builtSite ? 'pnpm exec wrangler dev --port 5174 --show-interactive-dev-session=false' : 'pnpm dev:preview --port 5174 --strictPort',
    env: { WRANGLER_SEND_METRICS: 'false' },
    url: 'http://localhost:5174',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
