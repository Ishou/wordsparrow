import { describe, expect, it } from 'vitest';
import { INDEXABLE_ROUTES, dailyPageHead, indexableHeadWithBreadcrumb } from '@/ui/seo';
import { Route as PlayRoute } from '@/ui/routes/play';

const route = (path: string) => INDEXABLE_ROUTES.find((r) => r.path === path)!;
const crumbs = (head: { scripts: ReadonlyArray<{ children: string }> }): string[] =>
  head.scripts.map(({ children }) => JSON.parse(children) as { itemListElement?: { name: string }[] }).flatMap(({ itemListElement = [] }) => itemListElement.map(({ name }) => name));

describe('what a search engine shows', () => {
  it.each(INDEXABLE_ROUTES)('keeps the title and the description of $path whole', ({ title, description }) => {
    expect(title.length).toBeLessThanOrEqual(60);
    expect(description.length).toBeLessThanOrEqual(155);
  });

  it('gives each page a title and a description of its own', () => {
    expect(new Set(INDEXABLE_ROUTES.map(({ title }) => title)).size).toBe(INDEXABLE_ROUTES.length);
    expect(new Set(INDEXABLE_ROUTES.map(({ description }) => description)).size).toBe(INDEXABLE_ROUTES.length);
  });

  it.each(['/', '/play', '/grilles', '/aide', '/a-propos'])('says « mots fléchés » in the title of %s', (path) => {
    expect(route(path).title.toLowerCase()).toContain('mots fléchés');
  });

  it('names a breadcrumb in a few words, without the site', () => {
    expect(crumbs(indexableHeadWithBreadcrumb('/grilles'))).toEqual(['Accueil', 'Anciennes grilles']);
    expect(crumbs((PlayRoute.options.head as unknown as () => { scripts: { children: string }[] })())).toEqual(['Accueil', 'Grille du jour']);
    expect(crumbs(dailyPageHead('2027-01-03', true))).toEqual(['Accueil', 'Mots fléchés par date', 'Mots fléchés du 3 janvier 2027']);
  });
});
