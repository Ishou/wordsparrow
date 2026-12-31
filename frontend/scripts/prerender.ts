// Build-time prerender. Runs after `vite build` from the `build`
// script in package.json. For each indexable route:
//   1. boot a tiny static-file HTTP server pointed at `dist/`
//   2. open the route in headless chromium (Playwright dev dep)
//   3. wait for hydration → <HeadContent /> populates the document head
//   4. dump document.documentElement.outerHTML
//   5. write to dist/<slug>.html (or dist/index.html for '/')
//
// The dist/<slug>.html file layout is deliberate: Cloudflare Pages
// serves it directly on requests to `/<slug>` with no redirect. The
// alternative dist/<slug>/index.html layout triggers Pages' default
// 308 to add a trailing slash on `/<slug>` requests, which Search
// Console flags as "page avec redirection" on every crawled URL.
// The companion `frontend/public/_redirects` rule sends `/<slug>/`
// traffic back to `/<slug>` so both forms resolve cleanly.
//
// Fails the build if any indexable route does not surface its
// per-route title (catches hydration bugs / route regressions).
//
// We deliberately use Playwright's chromium (already a dev dep) instead
// of adding puppeteer, vite-react-ssg, or @tanstack/start. Trade-off
// recorded in ADR-0035.

import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { createServer, type Server } from 'node:http';
import { readFileSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { extname, join, dirname, resolve, sep } from 'node:path';
import {
  INDEXABLE_ROUTES,
  NOINDEX_PRERENDER_ROUTES,
  PARAM_SHELL_ROUTES,
} from '../src/ui/seo/routeManifest.ts';
import { DAILY_GRIDS_PATH, dailyPagePath, dailyPageTitle } from '../src/ui/seo/dailyPages.ts';
import { fr } from '../src/ui/i18n/messages.fr.ts';
import { fetchDailyPuzzle, publishedDailies } from './dailyPageData.ts';
import { noindexHead, type RouteHead } from '../src/ui/seo/buildHead.ts';

const DIST = resolve(import.meta.dirname, '../dist');

// Routes whose loader hits the puzzle API. Their prerendered HTML must
// NOT bake the fixture body — on F5 the user would see a fixture→real
// swap. We render these in two passes (see `prerenderRoute`): pass A
// loads with the fixture so head() fires and produces the real meta /
// OG / JSON-LD; pass B leaves the puzzle endpoint hanging so the
// route's pendingComponent (skeleton) renders; we graft pass A's
// <head> onto pass B's body.

// Home + /play would bake the fixture grid (fixture→real swap on F5); /grilles' empty-archive stub would bake the Quotidiennes "Tu as tout joué" empty state, which flashes before hydration on any ?onglet=… deep link. All three graft the head onto a hung-loader skeleton body instead.
const PUZZLE_LOADING_ROUTES: ReadonlySet<string> = new Set(['/', '/play', '/grilles', '/grilles/en-cours']);

// Hang auth/survey so AuthProvider stays in `loading` and the anon-redirect effect never fires.
const AUTH_GATED_ROUTES: ReadonlySet<string> = new Set([
  ...NOINDEX_PRERENDER_ROUTES.map((r) => r.path),
  ...PARAM_SHELL_ROUTES.map((r) => r.prerenderPath),
]);

// Hang what they load so pendingComponent renders instead of the 503 catch-all's errorComponent.
const PARAM_SHELL_PATHS: ReadonlySet<string> = new Set(
  PARAM_SHELL_ROUTES.map((r) => r.prerenderPath),
);

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.json': 'application/json',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
};

function startStaticServer(
  rootDir: string,
  originalShell: string,
): Promise<{ server: Server; port: number }> {
  const server = createServer((req, res) => {
    const urlPath = (req.url ?? '/').split('?')[0];
    // Always serve the in-memory shell for `/` and `/index.html`. Without
    // this, once the homepage's prerender writes its post-hydration HTML
    // to `dist/index.html`, every subsequent route's SPA-shell load would
    // pick up the homepage's per-route head tags (og:image, canonical,
    // <title>, etc.) and `<HeadContent />` would inject the route's own
    // tags on top — leaving duplicate head tags in the dumped outerHTML.
    if (urlPath === '/' || urlPath === '/index.html') {
      res.writeHead(200, { 'Content-Type': MIME['.html']! });
      res.end(originalShell);
      return;
    }
    const rootWithSep = rootDir.endsWith(sep) ? rootDir : rootDir + sep;
    const candidate = resolve(rootDir, '.' + urlPath);
    if (!candidate.startsWith(rootWithSep)) {
      res.writeHead(200, { 'Content-Type': MIME['.html']! });
      res.end(originalShell);
      return;
    }
    let isDir = false;
    let notFound = false;
    try {
      isDir = statSync(candidate).isDirectory();
    } catch {
      notFound = true;
    }
    if (notFound) {
      // SPA fallback: serve the in-memory clean shell so the client
      // router can resolve the route from a duplicate-free starting state.
      res.writeHead(200, { 'Content-Type': MIME['.html']! });
      res.end(originalShell);
      return;
    }
    const filePath = isDir ? resolve(candidate, 'index.html') : candidate;
    try {
      const body = readFileSync(filePath);
      const ext = extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream' });
      res.end(body);
    } catch {
      res.writeHead(404);
      res.end('Not found');
    }
  });
  return new Promise((resolveFn) => {
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (typeof addr !== 'object' || addr === null) {
        throw new Error('static server did not bind to a port');
      }
      resolveFn({ server, port: addr.port });
    });
  });
}

interface PrerenderError {
  readonly path: string;
  readonly reason: string;
}

// Canonical example payload for `GET /v1/puzzles/daily` (and
// `GET /v1/puzzles/{puzzleId}`). Mirrors the OpenAPI example committed
// next to the spec — same fixture MSW seeds preview deploys with — so
// the loader resolves and head() can fire (head() runs after the loader
// per TanStack Router's executeHead order). For puzzle-loading routes
// we then do a second pass with the endpoint hanging so the body is the
// skeleton; we merge the first pass's <head> over the second pass's body.
const PUZZLE_FIXTURE_PATH = resolve(
  import.meta.dirname,
  '../../grid/api/examples/get-puzzle-200.json',
);
const PUZZLE_FIXTURE_BODY = readFileSync(PUZZLE_FIXTURE_PATH, 'utf8');

type PuzzleStub = 'fixture' | 'hang';

// Baked in, matomo.js would load before the app configures it, then count nothing, and load for players who object.
function contentOf(page: Page): Promise<string> {
  return page.evaluate(() => {
    document.querySelector('script[data-matomo]')?.remove();
    // Vite writes the full address of the chunks it preloads: baked in, each visitor's browser would call its own machine.
    for (const link of document.querySelectorAll(`link[href^="${location.origin}/"]`)) {
      link.setAttribute('href', link.getAttribute('href')!.slice(location.origin.length));
    }
    return `<!DOCTYPE html>${document.documentElement.outerHTML}`;
  });
}

async function loadRoute(
  context: BrowserContext,
  baseUrl: string,
  route: { path: string; title: string; puzzleBody?: string; listBody?: string },
  puzzleStub: PuzzleStub,
): Promise<string> {
  const page = await context.newPage();
  try {
    // Fail every external request fast (Matomo, OTel, any future
    // analytics endpoint). Letting them hang holds the page open; a
    // synthetic 503 lets the SDK no-op. Local static-server requests
    // (the bundle, sitemap, OG image, etc.) pass through untouched.
    await page.route('**/*', (route_) => {
      const url = route_.request().url();
      if (url.startsWith(baseUrl)) {
        return route_.continue();
      }
      return route_.fulfill({
        status: 503,
        contentType: 'application/json',
        body: '{"error":"prerender-no-network"}',
      });
    });
    // Order matters: Playwright uses LIFO dispatch — last-registered
    // route handler has highest priority. The puzzle stub runs before
    // the broader catch-all above.
    if (puzzleStub === 'fixture') {
      await page.route('**/v1/puzzles/**', (route_) => {
        // /daily/list expects a `{items, hasMore}` envelope; puzzle-shaped body crashes the /grilles loader.
        const body = route_.request().url().includes('/v1/puzzles/daily/list')
          ? (route.listBody ?? '{"items":[],"hasMore":false}')
          : (route.puzzleBody ?? PUZZLE_FIXTURE_BODY);
        return route_.fulfill({ status: 200, contentType: 'application/json', body });
      });
    } else {
      await page.route('**/v1/puzzles/**', () => {
        // Intentional no-op: leave the request hanging so the route's
        // pendingComponent (skeleton) renders.
      });
    }
    if (AUTH_GATED_ROUTES.has(route.path)) {
      await page.route('**/v1/auth/**', () => { /* hang */ });
      await page.route('**/v1/survey/**', () => { /* hang */ });
    }
    if (PARAM_SHELL_PATHS.has(route.path)) {
      await page.route('**/v1/lobbies/**', () => { /* hang */ });
      await page.route('**/grilles-papier/**', () => { /* hang */ });
    }
    await page.goto(`${baseUrl}${route.path}`, {
      waitUntil: 'domcontentloaded',
      timeout: 30_000,
    });
    if (PARAM_SHELL_PATHS.has(route.path)) {
      // head() never fires while the loader hangs, so canonical/title are unreachable — the pendingComponent's status node is the ready-signal.
      await page.waitForSelector('[role="status"]', { timeout: 10_000 });
      return await contentOf(page);
    }
    // canonical link is a stronger ready-signal than title; pendingMs:0 lets title fire early.
    if (puzzleStub === 'fixture') {
      await page.waitForSelector('link[rel="canonical"]', { state: 'attached', timeout: 5_000 });
    }
    // The list of the days has its title before its days.
    if (route.listBody !== undefined) await page.waitForFunction(() => document.querySelector('main') && !document.querySelector('main [data-live]'), undefined, { timeout: 5_000 });
    // One title only: the loading screen's own can still be mounted for a moment after the route's appears.
    await page.waitForFunction(
      (expected) => document.title === expected && document.querySelectorAll('head > title').length === 1,
      route.title,
      { timeout: 5_000 },
    );
    if (puzzleStub === 'hang') {
      // Belt-and-braces: ensure the skeleton's status sentinel
      // ("Chargement…" / "Chargement de la grille…") is in the DOM
      // before dumping. pendingComponent only mounts after TanStack
      // Router's pendingMs elapses (200 ms on these routes).
      await page.waitForSelector('main [role="status"]', { timeout: 5_000 });
    }
    // What depends on the day or the player is unknown here: the app draws it as it starts.
    await page.evaluate(() => document.querySelectorAll('[data-live]').forEach((node) => node.remove()));
    return await contentOf(page);
  } finally {
    await page.close();
  }
}

// Graft the fully-loaded route's head metadata onto the skeleton body so
// the prerendered HTML keeps complete SEO + share-preview tags without
// baking the fixture grid. Two layers to preserve:
//   1. The <head> block (title, meta, link, canonical, OG/Twitter cards).
//   2. <script type="application/ld+json"> tags. React 19 hoists <title>
//      / <meta> / <link> rendered inline up to <head>, but does NOT
//      hoist inline <script>, so JSON-LD blocks stay in the body where
//      <HeadContent /> renders them (inside #root). Without this second
//      pass we silently lose Game / BreadcrumbList / Organization
//      schema on /grille and /.
function mergeHeadIntoBody(metaHtml: string, bodyHtml: string): string {
  const headMatch = /<head[^>]*>([\s\S]*?)<\/head>/.exec(metaHtml);
  if (!headMatch) {
    throw new Error('mergeHeadIntoBody: no <head> in source HTML');
  }
  const ldJsonRe = /<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>/g;
  let merged = bodyHtml.replace(/<head[^>]*>[\s\S]*?<\/head>/, () => headMatch[0]);
  // A route without a loader has written its own in the skeleton already.
  const ldJsonScripts = metaHtml.match(ldJsonRe)?.filter((script) => !bodyHtml.includes(script)) ?? [];
  if (ldJsonScripts.length > 0) {
    // Inject just inside #root so the scripts are part of the
    // hydratable React tree (matches where HeadContent emitted them in
    // pass A). React replaces them on hydration with the same content,
    // so no mismatch warning fires.
    merged = merged.replace(
      /<div id="root">/,
      () => `<div id="root">${ldJsonScripts.join('')}`,
    );
  }
  return merged;
}

function renderHeadTags(head: RouteHead): string {
  const meta = head.meta.map((entry) =>
    'title' in entry
      ? `<title>${entry.title}</title>`
      : `<meta ${'property' in entry ? `property="${entry.property}"` : `name="${entry.name}"`} content="${entry.content}">`,
  );
  const links = head.links.map((link) => `<link rel="${link.rel}" href="${link.href}">`);
  return [...meta, ...links].join('');
}

// The hung-loader shells never run head(); reuse noindexHead so the shell's tags can't drift from the hydrated route's own metadata.
function injectShellHead(html: string, meta: { title: string; description: string }): string {
  const tags = renderHeadTags(noindexHead(meta.title, meta.description));
  return html.replace('</head>', `${tags}</head>`);
}

async function prerenderRoute(
  context: BrowserContext,
  baseUrl: string,
  route: { path: string; title: string; outSlug?: string; description?: string; puzzleBody?: string; listBody?: string },
): Promise<PrerenderError | null> {
  try {
    let fullHtml = await loadRoute(context, baseUrl, route, route.outSlug == null ? 'fixture' : 'hang');
    if (route.outSlug != null && route.description != null) {
      fullHtml = injectShellHead(fullHtml, { title: route.title, description: route.description });
    }
    let html = fullHtml;
    if (PUZZLE_LOADING_ROUTES.has(route.path)) {
      // Second pass: render the skeleton (hang the puzzle endpoint),
      // then graft the first pass's <head> onto it. This avoids baking
      // the fixture grid into the prerendered HTML — on F5 the user
      // would otherwise see a fixture-then-real grid swap — while
      // keeping the head metadata that crawlers / share previews need.
      const skeletonHtml = await loadRoute(context, baseUrl, route, 'hang');
      html = mergeHeadIntoBody(fullHtml, skeletonHtml);
    }
    const slug = route.outSlug ?? route.path.slice(1);
    const outPath = route.path === '/'
      ? join(DIST, 'index.html')
      : join(DIST, `${slug}.html`);
    mkdirSync(dirname(outPath), { recursive: true });
    writeFileSync(outPath, html, 'utf8');
    console.warn(`[prerender] ok ${route.path} -> ${outPath.replace(DIST, 'dist')}`);
    return null;
  } catch (err) {
    return { path: route.path, reason: (err as Error).message };
  }
}

async function main(): Promise<void> {
  // Pin the original Vite-built shell in memory before any prerender pass
  // writes to dist/. Every route's prerender starts from this shell — no
  // previously-written page's per-route head tags leak into the next
  // route's SPA-shell load. After all routes prerender, the homepage's
  // HTML overwrites `dist/index.html` last (so direct hits on `/` see
  // the homepage's per-route tags as expected).
  //
  // The shell itself only carries non-route-specific head bits (charset,
  // viewport, theme-color, favicons, manifest). `<HeadContent />` appends
  // new <title>, <meta>, and <link> elements rather than replacing
  // existing ones, so the shell must NOT ship per-route defaults
  // (<title>, og:*, twitter:*, description, canonical) — they'd
  // duplicate in every dumped outerHTML.
  const originalShell = readFileSync(join(DIST, 'index.html'), 'utf8');
  // Clean shell for unknown URLs: the app starts and shows its own 404 screen (ADR-0090).
  writeFileSync(join(DIST, '404.html'), originalShell, 'utf8');
  const { server, port } = await startStaticServer(DIST, originalShell);
  const baseUrl = `http://127.0.0.1:${port}`;
  console.warn(`[prerender] static server listening on ${baseUrl}`);

  const browser = await chromium.launch();
  // Block service-worker registration. The prod build registers
  // workbox via vite-plugin-pwa, and the SW intercepts every fetch
  // (including the route loader's API call). With it active, even a
  // synthesised network failure stays trapped inside the SW, the
  // loader never rejects, and the route stays on its pendingComponent
  // forever — head() never fires. Blocking SWs at the context level
  // keeps the runtime page identical to the bundle a search-engine
  // crawler sees on a cold visit (no SW yet).
  const context = await browser.newContext({ serviceWorkers: 'block' });
  await context.addInitScript(() => {
    try {
      // The home's flourish belongs to each visitor's own day.
      localStorage.setItem('wordsparrow.arrival', new Date().toDateString());
    } catch {
      // Sandboxed contexts (none in CI) — fall through.
    }
  });
  const allRoutes = [
    ...INDEXABLE_ROUTES.map((r) => ({ path: r.path, title: r.title })),
    ...NOINDEX_PRERENDER_ROUTES,
    ...PARAM_SHELL_ROUTES.map((r) => ({
      path: r.prerenderPath,
      title: r.title,
      outSlug: r.outSlug,
      description: r.description,
    })),
  ];
  const errors: PrerenderError[] = [];
  const dailyApiUrl = process.env.DAILY_PAGES_API_URL;
  let dailyPages = 0;
  try {
    for (const route of allRoutes) {
      const err = await prerenderRoute(context, baseUrl, route);
      if (err) errors.push(err);
    }
    const dailies = await publishedDailies({ apiUrl: dailyApiUrl });
    // Before the pages it lists: their folder would hide its address from the static server.
    const hubError = await prerenderRoute(context, baseUrl, { path: DAILY_GRIDS_PATH, title: fr['seo.dailyGrids.title'], listBody: JSON.stringify({ items: dailies, hasMore: false }) });
    if (hubError) errors.push(hubError);
    for (const { date: day } of dailies) {
      const puzzleBody = await fetchDailyPuzzle(dailyApiUrl!, day);
      const err = await prerenderRoute(context, baseUrl, { path: dailyPagePath(day), title: dailyPageTitle(day), puzzleBody });
      if (err) errors.push(err);
      dailyPages += 1;
    }
  } finally {
    await context.close();
    await browser.close();
    server.close();
  }

  if (errors.length > 0) {
    console.error('[prerender] FAILED:');
    for (const e of errors) console.error(`  - ${e.path}: ${e.reason}`);
    process.exit(1);
  }
  console.warn(`[prerender] OK — ${allRoutes.length} routes, ${dailyPages} daily pages`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
