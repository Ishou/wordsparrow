// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { existsSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { unstable_startWorker } from 'wrangler';
import { INDEXABLE_ROUTES, NOINDEX_PRERENDER_ROUTES, PARAM_SHELL_ROUTES } from '@/ui/seo';

const FRONTEND = resolve(__dirname, '..');
const DIST = resolve(FRONTEND, 'dist');
const IMMUTABLE = 'public, max-age=31536000, immutable';
const REVALIDATE = 'public, max-age=0, must-revalidate';

// Runs after `pnpm build` (`pnpm test:post-build`): dist/ served by Cloudflare's own asset worker, with the deployed config (ADR-0090).
describe.skipIf(!existsSync(resolve(DIST, '404.html')))('static hosting (post-build)', () => {
  let worker: Awaited<ReturnType<typeof unstable_startWorker>>;
  let baseUrl: URL;

  beforeAll(async () => {
    worker = await unstable_startWorker({
      config: resolve(FRONTEND, 'wrangler.jsonc'),
      dev: { server: { port: 0 }, inspector: false, persist: false, logLevel: 'error' },
    });
    await worker.ready;
    baseUrl = await worker.url;
  }, 30_000);

  afterAll(() => worker?.dispose());

  const get = (path: string) => fetch(new URL(path, baseUrl), { redirect: 'manual' });

  it.each(['/assets/x.js', '/assets/x.css', '/assets/deep/x.js'])('answers a missing %s with a 404 that is not kept', async (path) => {
    const response = await get(path);
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe(REVALIDATE);
  });

  it('serves every built asset as immutable', async () => {
    const assets = readdirSync(resolve(DIST, 'assets'), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile());
    expect(assets.length).toBeGreaterThan(0);
    for (const { name } of assets) {
      const response = await get(`/assets/${name}`);
      await response.body?.cancel();
      expect([name, response.status, response.headers.get('cache-control')]).toEqual([name, 200, IMMUTABLE]);
    }
  });

  it('answers an unknown page with a 404 that still starts the app, without the homepage', async () => {
    const response = await get('/does-not-exist');
    const html = await response.text();
    expect(response.status).toBe(404);
    expect(html).toContain('<div id="root">');
    expect(html).toMatch(/<script type="module"[^>]* src="\/assets\//);
    expect(html).not.toContain('"@type":"WebApplication"');
  });

  it.each([...INDEXABLE_ROUTES, ...NOINDEX_PRERENDER_ROUTES])('serves $path from its own page', async ({ path, title }) => {
    const response = await get(path);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`<title>${title}</title>`);
  });

  it.each(PARAM_SHELL_ROUTES)('rewrites $prerenderPath to its shell', async ({ prerenderPath, title }) => {
    const response = await get(prerenderPath);
    expect(response.status).toBe(200);
    expect(await response.text()).toContain(`<title>${title}</title>`);
  });

  it.each([
    ['/grille', '/play'],
    ['/grille/', '/play'],
    ['/grille?date=2026-07-01', '/play?date=2026-07-01'],
    ['/accueil', '/'],
    ['/accueil/', '/'],
    ['/privacy', '/confidentialite'],
    ['/privacy/', '/confidentialite'],
    ['/menu', '/reglages'],
    ['/sondage', '/contribuer'],
    ['/grilles/', '/grilles'],
  ])('redirects %s to %s', async (from, to) => {
    const response = await get(from);
    expect([response.status, response.headers.get('location')]).toEqual([308, to]);
  });

  it('keeps the service worker and the site-wide security headers', async () => {
    expect((await get('/sw.js')).headers.get('cache-control')).toBe('no-cache');
    for (const path of ['/', '/assets/x.js']) expect((await get(path)).headers.get('x-content-type-options')).toBe('nosniff');
  });
});
