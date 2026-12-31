import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DAILY_GRIDS_PATH,
  INDEXABLE_ROUTES,
  NOINDEX_PRERENDER_ROUTES,
  PARAM_SHELL_ROUTES,
  SITE_BASE_URL,
} from '@/ui/seo';
import { OG_SIZE } from '@/ui/seo/ogImages';

const DIST = resolve(__dirname, '../dist');

// This suite asserts the *post-build* state of dist/. It MUST be run
// after `pnpm build`. CI runs it via `pnpm test:post-build` (added in
// Task 11). Running locally without a prior build will fail.
describe.skipIf(!existsSync(resolve(DIST, 'index.html')))(
  'prerender output (post-build)',
  () => {
    it.each(INDEXABLE_ROUTES)('emits prerender HTML for $path', (route) => {
      const expectedPath =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      expect(existsSync(expectedPath)).toBe(true);
    });

    // Noindex routes get their own shell — hard load serves route HTML, not the home shell.
    it.each(NOINDEX_PRERENDER_ROUTES)('emits a noindex shell for $path', (route) => {
      const html = readFileSync(resolve(DIST, `${route.path.slice(1)}.html`), 'utf8');
      expect(html).toContain(`<title>${route.title}</title>`);
      expect(html).toContain('content="noindex,follow"');
    });

    it.each(INDEXABLE_ROUTES)('embeds the route title in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      expect(html).toContain(`<title>${route.title}</title>`);
    });

    it.each(INDEXABLE_ROUTES)('embeds the route description in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      expect(html).toContain(`content="${route.description}"`);
    });

    it.each(INDEXABLE_ROUTES)('embeds the canonical link in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      expect(html).toContain(`href="${SITE_BASE_URL}${route.path}"`);
    });

    it('leaves the audience measurement script for the app to load', () => {
      const pages = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
      expect(pages.filter((file) => readFileSync(resolve(DIST, file), 'utf8').includes('matomo.js'))).toEqual([]);
    });

    it('names no address of the machine that built the pages', () => {
      const pages = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
      expect(pages.filter((file) => /127\.0\.0\.1|localhost/.test(readFileSync(resolve(DIST, file), 'utf8')))).toEqual([]);
    });

    it('emits dist/sitemap.xml referencing every indexable route', () => {
      const xml = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
      for (const r of INDEXABLE_ROUTES) {
        expect(xml).toContain(`<loc>${SITE_BASE_URL}${r.path}</loc>`);
      }
    });

    // Empty in a build without the API: the list must then stay out of the index (ADR-0124).
    it('lists on /mots-fleches exactly the days that have a page', () => {
      const linksOf = (text: string) => [...new Set([...text.matchAll(/\/mots-fleches\/(\d{4}-\d{2}-\d{2})/g)].map(([, date]) => date))];
      const hub = readFileSync(resolve(DIST, 'mots-fleches.html'), 'utf8');
      const xml = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
      const days = existsSync(resolve(DIST, 'mots-fleches')) ? readdirSync(resolve(DIST, 'mots-fleches')).map((file) => file.replace('.html', '')).sort().reverse() : [];
      expect(linksOf(hub)).toEqual(days);
      expect(linksOf(xml)).toEqual(days);
      expect(hub.includes('noindex')).toBe(days.length === 0);
      expect(xml.includes(`<loc>${SITE_BASE_URL}${DAILY_GRIDS_PATH}</loc>`)).toBe(days.length > 0);
    });

    it('does NOT include excluded routes in sitemap.xml', () => {
      const xml = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
      expect(xml).not.toContain('/lobby/');
      expect(xml).not.toContain('/join/');
      expect(xml).not.toContain('/privacy<');
    });

    it('sitemap.xml declares the image namespace', () => {
      const xml = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
      expect(xml).toContain(
        'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"',
      );
    });

    it.each(INDEXABLE_ROUTES)(
      'sitemap.xml carries image entry for $path',
      (route) => {
        const xml = readFileSync(resolve(DIST, 'sitemap.xml'), 'utf8');
        expect(xml).toContain(
          `<image:loc>${SITE_BASE_URL}${route.ogImage.path}</image:loc>`,
        );
      },
    );

    it('emits dist/robots.txt with the production Disallow set', () => {
      const robots = readFileSync(resolve(DIST, 'robots.txt'), 'utf8');
      expect(robots).toContain('Disallow: /lobby/');
      expect(robots).toContain('Disallow: /join/');
      expect(robots).toContain('Disallow: /privacy');
      expect(robots).toContain('Sitemap: https://wordsparrow.io/sitemap.xml');
    });

    // Param routes get one shell each; the _redirects 200-rewrites serve it for every concrete URL.
    it.each(PARAM_SHELL_ROUTES)('emits a param shell for $routePath', (route) => {
      const html = readFileSync(resolve(DIST, `${route.outSlug}.html`), 'utf8');
      expect(html).toContain(`<title>${route.title}</title>`);
      expect(html).toContain('content="noindex,follow"');
    });

    // A shell that carries the home-only JSON-LD is a copy of index.html — the fallback flash is back.
    it.each([...NOINDEX_PRERENDER_ROUTES.map((r) => `${r.path.slice(1)}.html`), ...PARAM_SHELL_ROUTES.map((r) => `${r.outSlug}.html`)])(
      'dist/%s does not carry the homepage body',
      (file) => {
        const html = readFileSync(resolve(DIST, file), 'utf8');
        expect(html).not.toContain('"@type":"WebApplication"');
        expect(html).not.toContain('"@type":"Organization"');
      },
    );

    // Smoke-check the built SW wired the navigation fallback to the SPA shell with a denylist; the denylist's route coverage is unit-tested in src/infrastructure/pwa/navigationDenylist.test.ts (build-shape-independent, unlike a regex over minified sw.js).
    it('wires the navigation fallback to the SPA shell with a denylist', () => {
      const sw = readFileSync(resolve(DIST, 'sw.js'), 'utf8');
      expect(sw).toContain('/index.html');
      expect(sw).toMatch(/denylist:/);
    });

    it('embeds JSON-LD WebApplication on the homepage', () => {
      const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
      expect(html).toContain('"@type":"WebApplication"');
      expect(html).toContain('"applicationCategory":"GameApplication"');
      expect(html).toContain('"inLanguage":"fr"');
    });

    it('embeds Organization JSON-LD on the homepage', () => {
      const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
      expect(html).toContain('"@type":"Organization"');
      expect(html).toContain('"name":"WordSparrow"');
      expect(html).toContain('"logo":"https://wordsparrow.io/icon-512-v2.png"');
    });

    it('does NOT embed Organization JSON-LD on non-homepage routes', () => {
      for (const path of ['play', 'aide', 'mentions-legales', 'confidentialite']) {
        const html = readFileSync(resolve(DIST, `${path}.html`), 'utf8');
        expect(html).not.toContain('"@type":"Organization"');
      }
    });

    // ADR-0074: /aide ships its own copy without an exported FAQ Q&A, so it has no FAQPage JSON-LD.

    it.each([
      ['aide', '/aide'],
      ['play', '/play'],
      ['grilles', '/grilles'],
      ['mentions-legales', '/mentions-legales'],
      ['confidentialite', '/confidentialite'],
    ])('embeds BreadcrumbList JSON-LD on /%s', (dir) => {
      const html = readFileSync(resolve(DIST, `${dir}.html`), 'utf8');
      expect(html).toContain('"@type":"BreadcrumbList"');
    });

    it('does NOT embed BreadcrumbList on the homepage (it is the root, not a child)', () => {
      const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
      expect(html).not.toContain('"@type":"BreadcrumbList"');
    });

    it('writes each piece of structured data once', () => {
      const pages = readdirSync(DIST, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.html'));
      const twice = pages.filter((file) => {
        const pieces = [...readFileSync(resolve(DIST, file), 'utf8').matchAll(/<script type="application\/ld\+json"[^>]*>(.*?)<\/script>/gs)].map(([, json]) => json);
        return new Set(pieces).size !== pieces.length;
      });
      expect(twice).toEqual([]);
    });

    it('embeds Game JSON-LD on /play', () => {
      const html = readFileSync(resolve(DIST, 'play.html'), 'utf8');
      expect(html).toContain('"@type":"Game"');
      expect(html).toContain('"genre":"Word puzzle"');
      expect(html).toContain('"gamePlatform":"Web browser"');
    });

    it('does NOT embed Game JSON-LD on the homepage', () => {
      const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
      expect(html).not.toContain('"@type":"Game"');
    });

    it.each(INDEXABLE_ROUTES)('emits exactly one <title> in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      const titleCount = (html.match(/<title>/g) ?? []).length;
      expect(titleCount).toBe(1);
    });

    it.each(INDEXABLE_ROUTES)('emits exactly one og:image in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      const ogImageCount = (html.match(/property="og:image"/g) ?? []).length;
      expect(ogImageCount).toBe(1);
    });

    it.each(INDEXABLE_ROUTES)('emits exactly one canonical link in dist/$path', (route) => {
      const file =
        route.path === '/'
          ? resolve(DIST, 'index.html')
          : resolve(DIST, `${route.path.slice(1)}.html`);
      const html = readFileSync(file, 'utf8');
      const canonicalCount = (html.match(/rel="canonical"/g) ?? []).length;
      expect(canonicalCount).toBe(1);
    });

    it.each(INDEXABLE_ROUTES)(
      'embeds the per-route og:image in dist/$path',
      (route) => {
        const file =
          route.path === '/'
            ? resolve(DIST, 'index.html')
            : resolve(DIST, `${route.path.slice(1)}.html`);
        const html = readFileSync(file, 'utf8');
        const expected = `${SITE_BASE_URL}${route.ogImage.path}`;
        expect(html).toContain(`property="og:image" content="${expected}"`);
        expect(html).toContain(`name="twitter:image" content="${expected}"`);
      },
    );

    // ADR-0074: v2 screens use minimal headers ("Bonjour"/"Aide"), not keyword-targeted H1s.

    // lazyMount keeps the closed-state Portal out of prerendered HTML; without it duplicate ids break hydration on mobile.
    it.each(INDEXABLE_ROUTES)(
      'does not bake the burger-menu Portal into dist/$path',
      (route) => {
        const file =
          route.path === '/'
            ? resolve(DIST, 'index.html')
            : resolve(DIST, `${route.path.slice(1)}.html`);
        const html = readFileSync(file, 'utf8');
        expect(html).not.toMatch(/data-scope="menu"[^>]*data-part="positioner"/);
        expect(html).not.toMatch(/data-scope="menu"[^>]*data-part="content"/);
      },
    );

    // The empty-archive prerender stub must bake the loading skeleton, not the Quotidiennes empty state that would flash on every /grilles?onglet=… deep link.
    it('bakes the loading skeleton into dist/grilles.html, not a terminal empty state', () => {
      const html = readFileSync(resolve(DIST, 'grilles.html'), 'utf8');
      expect(html).toContain('aria-label="Chargement des grilles"');
      expect(html).not.toContain('Tu as tout joué');
      expect(html).not.toContain('Aucune partie à plusieurs');
    });

    // The build does not know the player: a waiting card here would change height as soon as the app starts.
    it.each(['reglages', 'compte', 'abonnement', 'abonnement/succes', 'abonnement/annule', 'signalements', 'signalements/historique'])('leaves what depends on the player out of dist/%s.html', (name) => {
      const html = readFileSync(resolve(DIST, `${name}.html`), 'utf8');
      const main = new DOMParser().parseFromString(html, 'text/html').querySelector('main')!;
      expect(main.querySelector('a[href]')).not.toBeNull();
      expect(main.querySelectorAll('[role="status"], [aria-busy], [data-live]')).toHaveLength(0);
    });

    it('bakes the loading state of « Reprends » into dist/grilles/en-cours.html', () => {
      const html = readFileSync(resolve(DIST, 'grilles/en-cours.html'), 'utf8');
      expect(html).toContain('>Chargement des grilles</p>');
      expect(html).not.toContain('Tu as tout joué');
      expect(html).not.toContain('Aucune partie à plusieurs');
    });
  },
);

// File-existence checks for the per-route OG images. These run regardless
// of whether dist/ has been built — they assert the public/ checked-in
// assets, not the post-build output.
describe('per-route OG image assets', () => {
  it.each(INDEXABLE_ROUTES)(
    'public/<og image> has the size it announces and stays light for $path',
    (route) => {
      const png = readFileSync(resolve(__dirname, '..', 'public', route.ogImage.path.slice(1)));
      expect({ width: png.readUInt32BE(16), height: png.readUInt32BE(20) }).toEqual(OG_SIZE);
      expect(png.length).toBeLessThan(300_000);
    },
  );
});

