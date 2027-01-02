import { expect, test, type Locator } from '@playwright/test';
import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { settled } from './lib/play';

test('cards of one row share their height, and a day holds on one line on a computer', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 900 });
  await become(page, { ...PERSONAS.subscriber, past: Array.from({ length: 80 }, (_, i) => (i % 3 === 0 ? 45 : 70)) }, 'apresMidi');
  await page.goto('/grilles/en-cours');
  const cards = page.getByRole('main').getByRole('listitem').getByRole('link');
  await expect(cards.nth(79)).toBeAttached();
  await settled(page);
  const heights = () => cards.evaluateAll((all) => [...new Set(all.map((card) => Math.round(card.getBoundingClientRect().height)))]);
  expect(await heights()).toHaveLength(1);

  // A title that wraps, as with a larger text size: its neighbours follow.
  await cards.first().locator('span span').first().evaluate((title) => { title.textContent = 'Mercredi 30 septembre 2026, grille sur mesure'; });
  const row = await cards.evaluateAll((all) => all.slice(0, 3).map((card) => Math.round(card.getBoundingClientRect().height)));
  expect(new Set(row).size).toBe(1);
});

test('the places kept on a computer are as high as the cards that come', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await become(page, { ...PERSONAS.subscriber, past: [40, 60, 20] }, 'apresMidi');
  await page.addInitScript(() => {
    const send = window.fetch;
    const answer = new Promise<void>((next) => { window.addEventListener('answer', () => next(), { once: true }); });
    window.fetch = async (...request) => { await answer; return send(...request); };
  });
  await page.goto('/grilles/en-cours');
  const height = async (of: Locator) => Math.round((await of.boundingBox())!.height);
  const kept = await height(page.locator('[aria-busy="true"] > span').first());
  await page.evaluate(() => { window.dispatchEvent(new Event('answer')); });
  expect(await height(page.getByRole('main').getByRole('listitem').getByRole('link').first())).toBe(kept);
});
