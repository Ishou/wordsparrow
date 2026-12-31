// Pages for past dailies (ADR-0124). Imported by the Node build scripts, so no `@/` alias here.
import { fr } from '../i18n/messages.fr.ts';
import { breadcrumbJsonLd, gameJsonLd } from './jsonLd.ts';
import { buildHead, type RouteHead } from './buildHead.ts';
import { OG_IMAGES } from './ogImages.ts';
import { SITE_BASE_URL } from './routeManifest.ts';

// First daily generated entirely under the current clue rules.
export const DAILY_PAGES_FROM = '2027-01-03';

// Lists every page of a daily; the only one of them that the rest of the site links to.
export const DAILY_GRIDS_PATH = '/mots-fleches';

export function dailyPagePath(date: string): string {
  return `${DAILY_GRIDS_PATH}/${date}`;
}

export function shiftIsoDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Before the first page, nothing leads to their list. */
export const hasDailyPages = (today: string): boolean => today >= DAILY_PAGES_FROM;

export function isPublishedDay(date: string, today: string, from: string = DAILY_PAGES_FROM): boolean {
  return date >= from && date <= today;
}

/** "3 janvier 2027" from a UTC ISO date. */
export function fullDateFr(date: string): string {
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${date}T00:00:00Z`))
    .replace(/^1 /, '1er ');
}

function fill(template: string, date: string): string {
  return template.replace('{{date}}', fullDateFr(date));
}

export function dailyPageTitle(date: string): string {
  return fill(fr['seo.daily.title'], date);
}

type HeadWithScripts = RouteHead & { readonly scripts: Array<{ type: string; children: string }> };

export function dailyGridsHead(indexable: boolean): HeadWithScripts {
  const url = `${SITE_BASE_URL}${DAILY_GRIDS_PATH}`;
  return {
    ...buildHead({
      title: fr['seo.dailyGrids.title'],
      description: fr['seo.dailyGrids.description'],
      canonical: url,
      noindex: !indexable,
      ogImage: OG_IMAGES.grille,
    }),
    scripts: [
      {
        type: 'application/ld+json',
        children: breadcrumbJsonLd([
          { name: fr['seo.breadcrumb.accueil'], item: `${SITE_BASE_URL}/` },
          { name: fr['v2.dailyGrids.title'], item: url },
        ]),
      },
    ],
  };
}

export function dailyPageHead(
  date: string,
  published: boolean,
): HeadWithScripts {
  const title = dailyPageTitle(date);
  const description = fill(fr['seo.daily.description'], date);
  const url = `${SITE_BASE_URL}${dailyPagePath(date)}`;
  return {
    ...buildHead({
      title,
      description,
      canonical: url,
      noindex: !published,
      ogImage: OG_IMAGES.grille,
    }),
    scripts: [
      {
        type: 'application/ld+json',
        children: breadcrumbJsonLd([
          { name: fr['seo.breadcrumb.accueil'], item: `${SITE_BASE_URL}/` },
          { name: fr['v2.dailyGrids.title'], item: `${SITE_BASE_URL}${DAILY_GRIDS_PATH}` },
          { name: fill(fr['v2.dailyGrid.title'], date), item: url },
        ]),
      },
      { type: 'application/ld+json', children: gameJsonLd({ name: title, description, url }) },
    ],
  };
}
