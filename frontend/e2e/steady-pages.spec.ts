import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { EXAMPLE } from './lib/authored';
import { PHONE, settled } from './lib/play';

interface Shift extends PerformanceEntry { readonly sources: ReadonlyArray<{ readonly node: Node | null; readonly previousRect: DOMRect; readonly currentRect: DOMRect }> }

/** Holds every answer of the API back, and notes what changes place meanwhile. */
async function slowAndWatched(page: Page): Promise<() => Promise<ReadonlyArray<string>>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { shifts: string[] };
    seen.shifts = [];
    // Until its font is in, the text is laid out but not painted; the frame that brings it in is not a move either.
    let since = Infinity;
    const watching = new Promise<void>((begin) => {
      const look = () => requestAnimationFrame(() => {
        if (document.fonts.size === 0 || !document.fonts.check('16px "Nunito Variable"')) return look();
        requestAnimationFrame(() => {
          since = performance.now();
          begin();
        });
      });
      look();
    });
    const words = (node: Node | null) => (node instanceof Element ? node : node?.parentElement)?.textContent?.trim().slice(0, 40) ?? '';
    new PerformanceObserver((list) => {
      for (const { sources, startTime } of list.getEntries() as Shift[]) {
        if (startTime < since) continue;
        // What was waited for rises by 4 px as it fades in.
        seen.shifts.push(...sources.filter(({ previousRect: from, currentRect: to }) => Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y)) > 4.5).map(({ node, previousRect: from, currentRect: to }) => `${words(node)}: ${Math.round(from.x)},${Math.round(from.y)} to ${Math.round(to.x)},${Math.round(to.y)}`));
      }
    }).observe({ type: 'layout-shift', buffered: true });
    const send = window.fetch;
    window.fetch = async (...request) => {
      const url = String(request[0] instanceof Request ? request[0].url : request[0]);
      if (url.includes('/v1/')) {
        await watching;
        await new Promise((next) => setTimeout(next, url.includes('whoami') ? 600 : 1200));
      }
      return send(...request);
    };
  });
  return () => page.evaluate(() => (window as unknown as { shifts: string[] }).shifts);
}

for (const [device, use] of [['a phone', PHONE], ['a computer', {}]] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);

    for (const route of ['/creer', '/reglages', '/compte', '/abonnement', '/grilles', '/grilles/en-cours', '/grilles/a-finir', '/grilles/multijoueur', '/mes-grilles', `/mes-grilles/${EXAMPLE}`, `/pour-toi/${EXAMPLE}`]) {
      test(`${route}: what arrives takes the place kept for it`, async ({ page }) => {
        await page.addInitScript(() => localStorage.setItem('wordsparrow.signedInAs', 'Mésange'));
        await become(page, PERSONAS.subscriber, 'apresMidi');
        const shifts = await slowAndWatched(page);
        await page.goto(route);
        await page.waitForTimeout(2600);
        await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
        await settled(page);
        expect(await shifts()).toEqual([]);
      });
    }

    test('/reglages: a guest never seen before finds the settings where they stay', async ({ page }) => {
      await become(page, PERSONAS.visitor, 'apresMidi');
      const shifts = await slowAndWatched(page);
      await page.goto('/reglages');
      await expect(page.getByRole('heading', { name: 'Garde ta progression' })).toBeVisible();
      await settled(page);
      expect(await shifts()).toEqual([]);
    });

    test('/: games expected since the last visit take the place kept for them', async ({ page }) => {
      await page.addInitScript(() => {
        localStorage.setItem('wordsparrow.signedInAs', 'Mésange');
        localStorage.setItem('wordsparrow.home', JSON.stringify({ games: { width: 0, rows: [60, 60], seeAll: true } }));
      });
      await become(page, PERSONAS.subscriber, 'apresMidi');
      const shifts = await slowAndWatched(page);
      await page.goto('/');
      await expect(page.getByRole('link', { name: /^Avec Léa et Tom/ })).toBeVisible();
      await page.waitForTimeout(1200);
      await settled(page);
      expect(await shifts()).toEqual([]);
    });
  });
}
