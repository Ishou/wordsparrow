// Build-time sitemap.xml generator. Run after `vite build` from the
// `build` script in package.json. Reads INDEXABLE_ROUTES from the
// shared manifest so the sitemap can never drift from the routes
// the app actually indexes. See docs/superpowers/specs/2026-05-10-seo-...

import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import {
  INDEXABLE_ROUTES,
  SITE_BASE_URL,
  type IndexableRoute,
} from '../src/ui/seo/routeManifest.ts';
import { OG_IMAGES } from '../src/ui/seo/ogImages.ts';
import { DAILY_GRIDS_PATH, dailyPagePath } from '../src/ui/seo/dailyPages.ts';
import { publishedDays } from './dailyPageData.ts';

export function renderSitemap(
  routes: ReadonlyArray<Pick<IndexableRoute, 'path' | 'ogImage'>>,
  fallbackLastmod: string,
  lastmodForPath?: (path: string) => string,
): string {
  const urls = routes
    .map((r) => {
      const lastmod = lastmodForPath?.(r.path) ?? fallbackLastmod;
      const imageLoc = `${SITE_BASE_URL}${r.ogImage.path}`;
      return `  <url>\n    <loc>${SITE_BASE_URL}${r.path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <image:image><image:loc>${imageLoc}</image:loc></image:image>\n  </url>`;
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls}\n</urlset>\n`;
}

// Path mapping: which file's git history represents this route.
// '/' → index.tsx, '/play' → play.tsx, etc. (ADR-0074: v2 promoted to root).
const ROUTE_TO_FILE: Record<string, string> = {
  '/': 'frontend/src/ui/routes/index.tsx',
  '/play': 'frontend/src/ui/routes/play.tsx',
  '/grilles': 'frontend/src/ui/routes/grilles.tsx',
  '/aide': 'frontend/src/ui/routes/aide.tsx',
  '/mentions-legales': 'frontend/src/ui/routes/mentions-legales.tsx',
  '/confidentialite': 'frontend/src/ui/routes/confidentialite.tsx',
};

function gitLastmod(filePath: string): string | null {
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', filePath], {
      encoding: 'utf8',
      cwd: resolve(import.meta.dirname, '../..'),
    }).trim();
    if (!out) return null;
    return out.slice(0, 10); // YYYY-MM-DD
  } catch {
    return null;
  }
}

function todayISODate(): string {
  return new Date().toISOString().slice(0, 10);
}

async function main(): Promise<void> {
  const fallback = todayISODate();
  const days = await publishedDays({ apiUrl: process.env.DAILY_PAGES_API_URL });
  const routes = [
    ...INDEXABLE_ROUTES,
    ...(days.length > 0 ? [{ path: DAILY_GRIDS_PATH, ogImage: OG_IMAGES.grille }] : []),
    ...days.map((day) => ({ path: dailyPagePath(day), ogImage: OG_IMAGES.grille })),
  ];
  const xml = renderSitemap(routes, fallback, (path) => {
    const day = days.find((d) => dailyPagePath(d) === path);
    if (day) return day;
    if (path === DAILY_GRIDS_PATH) return days[0]!;
    const file = ROUTE_TO_FILE[path];
    if (!file) return fallback;
    const fromGit = gitLastmod(file);
    if (fromGit === null) {
      console.warn(
        `[sitemap] git history unavailable for ${file}; using build date ${fallback}`,
      );
      return fallback;
    }
    return fromGit;
  });
  const outPath = resolve(import.meta.dirname, '../dist/sitemap.xml');
  writeFileSync(outPath, xml, 'utf8');
  console.warn(`[sitemap] wrote ${outPath} (${routes.length} routes)`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
