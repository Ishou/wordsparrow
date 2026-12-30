// A phone lying down is too low for the grid, the clue and the keys one under the other: the last two stand beside the first (ADR-0129 §10).
import { expect, test, type Page } from '@playwright/test';

import { startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, boxOf, clueCard, GRID_ID, gridView, inHand, key, openGrid, PHONE, settled, still, tapCell, wordStart, writeLetter, zoomIn, zoomOut } from './lib/play';
import { startRace } from './lib/race';

test.use(PHONE);

/** The letter in hand is whole, in a grid beside the clue, above keys that all fit under it. */
async function expectBeside(page: Page, room: { readonly left: number; readonly right: number } = { left: 0, right: 0 }) {
  await still(page);
  const { width, height } = page.viewportSize()!;
  const [grid, clue, first, last, cell] = [await boxOf(gridView(page)), await boxOf(clueCard(page)), await boxOf(key(page, 'A')), await boxOf(key(page, 'N')), await boxOf(inHand(page))];
  expect(grid.x).toBeGreaterThanOrEqual(room.left);
  expect(grid.width).toBeGreaterThanOrEqual((width - room.left - room.right) / 2 - 1);
  expect(grid.height).toBeGreaterThanOrEqual(height - 61);
  expect(clue.x).toBeGreaterThanOrEqual(grid.x + grid.width);
  expect(clue.x + clue.width).toBeLessThanOrEqual(width - room.right);
  expect(first.y).toBeGreaterThanOrEqual(clue.y + clue.height + 4);
  expect(last.y + last.height).toBeLessThanOrEqual(height);
  expect(cell.x).toBeGreaterThanOrEqual(grid.x - 0.5);
  expect(cell.x + cell.width).toBeLessThanOrEqual(grid.x + grid.width + 0.5);
  expect(cell.y).toBeGreaterThanOrEqual(grid.y - 0.5);
  expect(cell.y + cell.height).toBeLessThanOrEqual(height + 0.5);
  // Room for a finger (WCAG 2.5.8): 24 px from one middle to the next where a key is narrower than that.
  const second = await boxOf(key(page, 'Z'));
  expect(second.x - first.x).toBeGreaterThanOrEqual(24);
}

for (const [width, height] of [[568, 320], [664, 330], [740, 300], [780, 280], [844, 390]] as const) {
  test(`the clue and the keys stand beside the grid at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGrid(page);
    await key(page, 'B').click();
    await expectBeside(page);
    await zoomOut(page);
    await still(page);
    await zoomIn(page);
    await expectBeside(page);
  });
}

test('a phone turned with a letter in hand keeps it in view, both ways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openGrid(page);
  await tapCell(wordStart(page));
  await writeLetter(page);
  const name = await inHand(page).getAttribute('aria-label');
  for (let turn = 0; turn < 2; turn++) {
    await page.setViewportSize({ width: 750, height: 330 });
    await expectBeside(page);
    await page.setViewportSize({ width: 390, height: 664 });
    await still(page);
    const [cell, clue] = [await boxOf(inHand(page)), await boxOf(clueCard(page))];
    expect(cell.y + cell.height).toBeLessThanOrEqual(clue.y);
    expect(cell.x).toBeGreaterThanOrEqual(0);
    expect(cell.x + cell.width).toBeLessThanOrEqual(390);
  }
  await expect(inHand(page)).toHaveAttribute('aria-label', name!);
});

test('nothing goes under the notch, on either side', async ({ page }) => {
  await page.setViewportSize({ width: 844, height: 340 });
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride' as never, { insets: { left: 47, right: 47, bottom: 21 } } as never);
  await openGrid(page);
  await expectBeside(page, { left: 47, right: 47 });
  const last = await boxOf(key(page, 'N'));
  expect(last.y + last.height).toBeLessThanOrEqual(340 - 21);
  expect((await boxOf(page.getByRole('button', { name: 'Retour' }))).x).toBeGreaterThanOrEqual(47);
  const menu = await boxOf(page.getByRole('button', { name: 'Options de la grille' }));
  expect(menu.x + menu.width).toBeLessThanOrEqual(844 - 47);
});

test('a shared game stands the same way', async ({ page }) => {
  await page.setViewportSize({ width: 664, height: 330 });
  await startMultiplayerGame(page);
  await settled(page);
  await expectBeside(page);
});

test('a race names everyone on one row, then stands the same way', async ({ page }) => {
  await page.setViewportSize({ width: 664, height: 330 });
  await startRace(page, 6);
  for (const racer of await page.getByRole('list', { name: 'Joueurs' }).getByRole('listitem').all()) await expect(racer).toBeInViewport({ ratio: 1 });
  await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
  await settled(page);
  await expectBeside(page);
});

test('a finished grid keeps its way to the results beside it', async ({ page }) => {
  await page.setViewportSize({ width: 664, height: 330 });
  await openGrid(page);
  await page.evaluate(({ id, all }) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${id}`, JSON.stringify({ e: all.flatMap(({ row, col, letter }) => [row, col, letter]), k: all.flatMap(({ row, col }) => [row, col]), s: 60 })), { id: GRID_ID, all: ANSWERS });
  await page.reload();
  await page.getByRole('button', { name: 'Revoir la grille' }).click();
  const results = page.getByRole('button', { name: 'Voir les résultats' });
  await expect(results).toBeInViewport({ ratio: 1 });
  const grid = await boxOf(gridView(page));
  expect((await boxOf(results)).x).toBeGreaterThanOrEqual(grid.x + grid.width);
});

// 960 px wide, a small tablet with the bars of its browser, and without.
test('a phone upright, split screen included, and a tablet on its side keep the clue under the grid', async ({ page }) => {
  for (const [width, height] of [[390, 664], [412, 400], [960, 472], [960, 528], [1024, 698], [1180, 750]] as const) {
    await page.setViewportSize({ width, height });
    await openGrid(page);
    const grid = await boxOf(gridView(page));
    expect(grid.width).toBe(width);
    const [clue, first] = [await boxOf(clueCard(page)), await boxOf(key(page, 'A'))];
    expect(clue.y).toBeGreaterThanOrEqual(grid.y + grid.height);
    expect(first.y).toBeGreaterThanOrEqual(clue.y + clue.height);
    expect(first.width).toBeGreaterThanOrEqual(24);
  }
});
