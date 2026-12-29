// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve } from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from '@playwright/test';

const DIST = resolve(__dirname, '../dist');
const MIME: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
const MAX_LOADS = 6;

// Runs after `pnpm build` (`pnpm test:post-build`): the built pages while a deploy leaves some files missing (ADR-0026).
describe.skipIf(!existsSync(join(DIST, '404.html')))('recovery from missing assets (post-build)', () => {
  let server: Server;
  let browser: Browser;
  let context: BrowserContext;
  let page: Page;
  let origin: string;
  let asked: string[];
  let refuse: (path: string, times: number) => boolean;
  let index: string;

  const times = (path: string | RegExp) => asked.filter((one) => (typeof path === 'string' ? one === path : path.test(one))).length;
  const CSS = /^\/assets\/index-.*\.css$/;
  const ENTRY = /^\/assets\/index-.*\.js$/;
  const bodyShown = () => page.evaluate(() => getComputedStyle(document.body).display !== 'none');
  const playable = () => page.waitForFunction(() => {
    const styled = [...document.styleSheets].some((sheet) => sheet.href?.includes('/assets/index-') && sheet.cssRules.length > 0);
    const started = Object.keys(document.getElementById('root')!).some((key) => key.startsWith('__reactContainer'));
    return styled && started && getComputedStyle(document.body).display !== 'none';
  }, null, { timeout: 25_000 });

  async function newContext(options: Parameters<Browser['newContext']>[0]) {
    context = await browser.newContext(options);
    page = await context.newPage();
  }

  beforeAll(async () => {
    index = readFileSync(join(DIST, 'index.html'), 'utf8');
    server = createServer((request, response) => {
      const path = new URL(request.url!, 'http://localhost').pathname;
      asked.push(path);
      const file = join(DIST, path === '/' ? 'index.html' : path);
      if (refuse(path, times(path)) || !existsSync(file) || !statSync(file).isFile()) {
        response.writeHead(404, { 'Cache-Control': 'public, max-age=0, must-revalidate' }).end();
        return;
      }
      response.writeHead(200, { 'Content-Type': MIME[extname(file)] ?? 'application/octet-stream', 'Cache-Control': 'no-cache' });
      response.end(extname(file) === '.html' ? index : readFileSync(file));
    });
    await new Promise<void>((done) => { server.listen(0, '127.0.0.1', done); });
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    // No other host answers. A route would do it too, but fails when a page goes away while it is asked.
    browser = await chromium.launch({ args: ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] });
  }, 30_000);

  afterAll(async () => {
    await browser?.close();
    server?.close();
  });

  beforeEach(async () => {
    asked = [];
    await newContext({ serviceWorkers: 'block' });
  });
  afterEach(() => context.close());

  it.each([['stylesheet', CSS], ['entry script', ENTRY]])('reloads until the %s is there', async (_, asset) => {
    refuse = (path, nth) => asset.test(path) && nth <= 2;
    await page.goto(origin);
    await playable();
    expect(times('/')).toBe(3);
    expect(await page.evaluate(() => window.name)).toBe('');
  }, 40_000);

  it('hides the page without its stylesheet, never the page that only lacks its script', async () => {
    refuse = (path) => CSS.test(path);
    await page.goto(origin);
    expect(await bodyShown()).toBe(false);
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    refuse = (path) => ENTRY.test(path);
    await page.goto(origin);
    expect(await bodyShown()).toBe(true);
  }, 40_000);

  it('gives up after a few reloads and shows the page, even with storage blocked', async () => {
    refuse = (path) => CSS.test(path);
    await page.addInitScript(() => {
      for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(window, name, { get() { throw new Error('blocked'); } });
    });
    await page.goto(origin);
    await expect.poll(() => times('/'), { timeout: 30_000 }).toBe(MAX_LOADS);
    await expect.poll(bodyShown).toBe(true);
    await page.waitForTimeout(5_000);
    expect(times('/')).toBe(MAX_LOADS);
  }, 60_000);

  it('shows the page at once when the device goes offline, and reloads when the network is back', async () => {
    refuse = () => false;
    await page.addInitScript(() => Object.defineProperty(navigator, 'onLine', { get: () => false }));
    await page.route((url) => CSS.test(url.pathname), (route) => route.abort('internetdisconnected'), { times: 1 });
    await page.goto(origin);
    expect(await bodyShown()).toBe(true);
    expect(times('/')).toBe(1);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await playable();
    expect(times('/')).toBe(2);
  }, 40_000);

  it('does not store the page of another version for offline use', async () => {
    await context.close();
    await newContext({});
    refuse = () => false;
    const current = index;
    const stored = () => page.evaluate(async () => (await caches.match('/index.html', { ignoreSearch: true })) !== undefined);
    const install = () => page.evaluate(async () => {
      const { installing } = await navigator.serviceWorker.register('/sw.js');
      return new Promise((done) => {
        installing!.addEventListener('statechange', () => {
          if (installing!.state === 'redundant' || installing!.state === 'activated') done(installing!.state);
        });
      });
    });
    await page.goto(`${origin}/robots.txt`);
    try {
      index = current.replace(/index-[\w-]+\.css/, 'index-OLD.css');
      expect(await install()).toBe('redundant');
      expect(await stored()).toBe(false);
      index = current;
      expect(await install()).toBe('activated');
      expect(await stored()).toBe(true);
    } finally {
      index = current;
    }
    refuse = (path) => CSS.test(path);
    await page.goto(origin);
    await playable();
  }, 60_000);
});
