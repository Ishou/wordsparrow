import { expect, test, type Page } from '@playwright/test';

import { boxOf, clueRail, letterAt, letters, openGrid, tapCell } from './lib/play';

const zoom = (page: Page, name: 'Zoomer' | 'Dézoomer') => clueRail(page).getByRole('button', { name, exact: true }).click();
const width = async (page: Page) => (await boxOf(letters(page).first())).width;

async function zoomedIn(page: Page): Promise<void> {
  const before = await width(page);
  await zoom(page, 'Zoomer');
  await zoom(page, 'Zoomer');
  await expect.poll(() => width(page)).toBeGreaterThan(before * 1.3);
}

test('zooming in then out gives the whole grid back', async ({ page }) => {
  await openGrid(page);
  const before = await width(page);
  await zoomedIn(page);
  await zoom(page, 'Dézoomer');
  await zoom(page, 'Dézoomer');
  await expect.poll(async () => Math.abs((await width(page)) - before)).toBeLessThan(1);
});

test('dragging a zoomed grid moves it without taking another cell', async ({ page }) => {
  await openGrid(page);
  await zoomedIn(page);
  const inHand = page.locator('input:focus');
  const held = (await inHand.count()) ? await inHand.getAttribute('aria-label') : null;
  const cell = letterAt(page, 7, 7);
  const { x, y, width: size } = await boxOf(cell);
  await page.mouse.move(x + size / 2, y + size / 2);
  await page.mouse.down();
  await page.mouse.move(x - 40, y - 30, { steps: 8 });
  await page.mouse.up();
  // A side that already fits has no room to move.
  await expect.poll(async () => { const now = await boxOf(cell); return x - now.x + (y - now.y); }).toBeGreaterThan(20);
  expect((await inHand.count()) ? await inHand.getAttribute('aria-label') : null).toBe(held);
});

test('a cell can still be picked once zoomed in', async ({ page }) => {
  await openGrid(page);
  await zoomedIn(page);
  await tapCell(letterAt(page, 7, 7));
  await expect(letterAt(page, 7, 7)).toBeFocused();
});
