import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { PHONE, settled } from './lib/play';

test.use(PHONE);

const top = (page: Page) => page.getByRole('main').evaluate((main) => main.scrollTop);

/** Every page that came in since the site was opened. */
async function watchArrivals(page: Page): Promise<() => Promise<number>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { arrivals: number };
    seen.arrivals = 0;
    addEventListener('animationstart', (event) => { if (event.animationName === 'wsPageIn') seen.arrivals += 1; }, true);
  });
  return () => page.evaluate(() => (window as unknown as { arrivals: number }).arrivals);
}

test('a page comes in when gone on to, and the one before is found as it was left', async ({ page }) => {
  await answerWith(page, GUEST);
  const arrivals = await watchArrivals(page);
  await page.goto('/');
  await settled(page);
  expect(await arrivals()).toBe(0);

  // A click scrolls to a link too near the edge: done before, so that the height is the one the page is left at.
  await page.getByRole('link', { name: 'Confidentialité' }).scrollIntoViewIfNeeded();
  await settled(page);
  const left = await top(page);
  expect(left).toBeGreaterThan(50);
  await page.getByRole('link', { name: 'Confidentialité' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  // Its bar and its words, together.
  await expect.poll(arrivals).toBe(2);
  expect(await top(page)).toBe(0);

  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => top(page)).toBe(left);
  await page.goForward();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  expect(await arrivals()).toBe(2);
});

test('Back without history leads up a page, which does not come in', async ({ page }) => {
  await answerWith(page, GUEST);
  const arrivals = await watchArrivals(page);
  await page.goto('/abonnement');
  await settled(page);
  await page.getByRole('link', { name: 'Retour' }).click();
  await expect(page).toHaveURL(/\/reglages$/);
  await settled(page);
  expect(await arrivals()).toBe(0);
});

test('a grid is there at once', async ({ page }) => {
  await answerWith(page, GUEST);
  const arrivals = await watchArrivals(page);
  await page.goto('/');
  await settled(page);
  await page.getByRole('main').getByRole('link', { name: /jouer|commencer/i }).first().click();
  await expect(page).toHaveURL(/\/play/);
  expect(await arrivals()).toBe(0);
});
