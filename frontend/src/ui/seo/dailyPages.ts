// Pages for past dailies (ADR-0124). Imported by the Node build scripts, so no `@/` alias here.
import { fr } from '../i18n/messages.fr.ts';
import { breadcrumbJsonLd, gameJsonLd } from './jsonLd.ts';
import { buildHead, type RouteHead } from './buildHead.ts';
import { SITE_BASE_URL } from './routeManifest.ts';

// First daily generated entirely under the current clue rules.
export const DAILY_PAGES_FROM = '2027-01-03';

export const DAILY_PAGES_OG_IMAGE = '/og-grille.png';

export function dailyPagePath(date: string): string {
  return `/mots-fleches/${date}`;
}

export function shiftIsoDate(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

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

export function dailyPageHead(
  date: string,
  published: boolean,
): RouteHead & { readonly scripts: Array<{ type: string; children: string }> } {
  const title = dailyPageTitle(date);
  const description = fill(fr['seo.daily.description'], date);
  const url = `${SITE_BASE_URL}${dailyPagePath(date)}`;
  return {
    ...buildHead({
      title,
      description,
      canonical: url,
      noindex: !published,
      ogImage: `${SITE_BASE_URL}${DAILY_PAGES_OG_IMAGE}`,
    }),
    scripts: [
      {
        type: 'application/ld+json',
        children: breadcrumbJsonLd([
          { name: fr['seo.breadcrumb.accueil'], item: `${SITE_BASE_URL}/` },
          { name: fr['seo.route.grilles.title'], item: `${SITE_BASE_URL}/grilles` },
          { name: title, item: url },
        ]),
      },
      { type: 'application/ld+json', children: gameJsonLd({ name: title, description, url }) },
    ],
  };
}
