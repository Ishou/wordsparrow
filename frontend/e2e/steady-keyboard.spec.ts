import { expect, test, type Page } from '@playwright/test';

import { boxOf, key, openGrid, PHONE } from './lib/play';

test.use(PHONE);

const LETTERS = [...'AQWXCVBN'];

async function places(page: Page, width: number) {
  await page.setViewportSize({ width, height: 900 });
  await openGrid(page);
  const origin = await boxOf(key(page, 'A'));
  const boxes = await Promise.all([...LETTERS, 'Effacer'].map((label) => boxOf(key(page, label))));
  return boxes.map(({ x, width: wide }) => [x - origin.x, wide].map(Math.round));
}

test('every key stays in place, whether or not the grid has a second view', async ({ page }) => {
  // Both widths give the keyboard its full size; only the narrower one is too small to read the whole grid.
  const withViews = await places(page, 560);
  await expect(page.getByRole('button', { name: 'Voir toute la grille' })).toBeVisible();
  const withoutViews = await places(page, 900);
  await expect(page.getByRole('button', { name: /^Voir (toute )?la grille/ })).toHaveCount(0);
  expect(withoutViews).toEqual(withViews);
});
