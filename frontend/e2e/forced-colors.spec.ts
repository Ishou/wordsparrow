// With the colours of the player's device (Windows contrast themes), the grid is still told apart without its own.
import { expect, test, type Page } from '@playwright/test';

import { ANSWERS, GRID_ID, openGrid, PHONE, tapCell, wordStart } from './lib/play';

const looks = (page: Page) => page.evaluate(() => {
  const look = (selector: string) => {
    const { backgroundColor, outlineStyle, outlineWidth, outlineColor } = getComputedStyle(document.querySelector(selector)!);
    return `${backgroundColor} ${outlineStyle === 'none' ? '' : `${outlineWidth} ${outlineColor}`}`;
  };
  return {
    empty: look('[data-cell-state="empty"]'),
    word: look('[data-cell-state="activeWord"]'),
    inHand: look('[data-cell-state="active"]'),
    clue: look('[data-defcell] > :not([data-current])'),
    clueInHand: look('[data-defcell] > [data-current]'),
  };
});

for (const colorScheme of ['light', 'dark'] as const) {
  test(`the word, the cell and the clues are told apart in the ${colorScheme} colours of the device`, async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active', colorScheme });
    await openGrid(page);
    await tapCell(wordStart(page));
    const { empty, word, inHand, clue, clueInHand } = await looks(page);
    expect(new Set([empty, word, inHand, clue]).size).toBe(4);
    expect(clueInHand).toBe(inHand);
    await expect(wordStart(page)).toHaveCSS('outline-width', '0px');
  });
}

test('a clue found and the progress still show on a phone', async ({ browser }) => {
  const page = await (await browser.newContext({ ...PHONE, forcedColors: 'active' })).newPage();
  await openGrid(page);
  const found = ANSWERS.filter(({ row }) => row < 8);
  await page.evaluate(({ id, all }) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${id}`, JSON.stringify({ e: all.flatMap(({ row, col, letter }) => [row, col, letter]), k: all.flatMap(({ row, col }) => [row, col]), s: 60 })), { id: GRID_ID, all: found });
  await openGrid(page);
  await tapCell(wordStart(page));
  const clues = await page.locator('[data-defcell] > div:not([data-current])').evaluateAll((all) => all.map((clue) => getComputedStyle(clue).backgroundColor));
  expect(new Set(clues).size).toBe(2);
  await expect(page.locator('[data-blossom]').first()).toBeVisible();
  await expect(page.locator('[data-leaf]').first()).toBeVisible();
  const [track, done] = await page.getByRole('progressbar').evaluate((el) => [el, el.firstElementChild!].map((part) => getComputedStyle(part).backgroundColor));
  expect(done).not.toBe(track);
  await expect(page.getByRole('progressbar')).toHaveCSS('outline-style', 'solid');
  await page.context().close();
});

for (const asked of [{ forcedColors: 'active' }, { contrast: 'more' }] as const) test(`the name is of plain paper, ${Object.keys(asked)[0]}`, async ({ page }) => {
  await page.emulateMedia(asked);
  await page.goto('/');
  const name = page.getByRole('link', { name: 'WordSparrow, accueil' }).locator('[data-name]');
  await expect(name.locator('> path').first()).toBeVisible();
  for (const feathers of await name.locator('[clip-path]').all()) await expect(feathers).toBeHidden();
  if ('forcedColors' in asked) expect(await name.locator('> path').first().evaluate((letters) => getComputedStyle(letters).fill === getComputedStyle(letters.closest('a')!).color)).toBe(true);
});
