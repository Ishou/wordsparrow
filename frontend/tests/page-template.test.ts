import { describe, expect, it } from 'vitest';
import { createAppRouter } from '@/ui/router';
import { pageTemplate, UNKNOWN_PAGE } from '@/ui/lib/pageTemplate';
import type { AppRouterContext } from '@/ui/routes/__root';

const router = createAppRouter({ context: {} as AppRouterContext, multiplayer: true, emailAuth: true });
const templates = Object.values(router.routesById as Record<string, { fullPath?: string }>)
  .map((route) => route.fullPath)
  .filter((path): path is string => path !== undefined);
const withParameter = templates.filter((path) => path.includes('$'));

describe('pageTemplate', () => {
  it('covers the routes that hold a parameter', () => {
    expect(withParameter).toEqual(expect.arrayContaining(['/join/$code', '/lobby/$lobbyId', '/mots-fleches/$date']));
  });

  it.each(withParameter)('gives %s, never the value', (template) => {
    const page = pageTemplate(router, template.replace(/\$\w+/g, 'VALUE'));
    expect(page).toBe(template);
    expect(page).not.toContain('VALUE');
  });

  it.each(templates.filter((path) => !path.includes('$')))('keeps %s as it is', (path) => {
    expect(pageTemplate(router, path)).toBe(path);
  });

  it.each(['/VALUE', '/join/VALUE/more', '/lobby/VALUE/more', '/grilles/VALUE', '/lobby'])('gives one name to %s, which no route holds', (path) => {
    expect(pageTemplate(router, path)).toBe(UNKNOWN_PAGE);
  });

  it('ignores a slash at the end', () => {
    expect(pageTemplate(router, '/join/VALUE/')).toBe('/join/$code');
  });
});
