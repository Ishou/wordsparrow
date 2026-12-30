// A page zoomed in on a computer is a small window with a mouse: the grid keeps its room, and the page scrolls if it must.
import { expect, test, type Page } from '@playwright/test';

import { EXAMPLE } from './lib/authored';
import { startMultiplayerGame } from './lib/multiHelpers';
import { boxOf, clueCard, gridView, inHand, key, letters, openGrid, PHONE, settled, still, tapCell, wordStart } from './lib/play';

// A grid where each cell belongs to a word, as in every real one.
async function openSample(page: Page) {
  await page.goto(`/pour-toi/${EXAMPLE}`);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect(letters(page).first()).toBeAttached();
  await settled(page);
}
async function expectInView(page: Page, when: string) {
  await still(page);
  await expect(clueCard(page)).toBeInViewport({ ratio: 1 });
  await expect(async () => {
    const [cell, clue] = [await boxOf(inHand(page)), await boxOf(clueCard(page))];
    expect(cell.y, when).toBeGreaterThanOrEqual(0);
    expect(cell.y + cell.height, when).toBeLessThanOrEqual(clue.y);
  }).toPass({ timeout: 3000 });
}
const scrolls = (page: Page) => page.getByRole('main').evaluate((main) => main.scrollHeight - main.clientHeight);

for (const [zoom, width, height] of [[150, 853, 533], [200, 640, 400], [400, 320, 200]] as const) {
  test(`at ${zoom} %, the cell in hand and its clue stay in view while typing`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openSample(page);
    await expect(key(page, 'A')).toBeHidden();
    // Three cells and the gaps between them.
    expect((await boxOf(gridView(page))).height).toBeGreaterThanOrEqual(3 * 56 + 2 * 2);
    if (zoom < 400) expect(await scrolls(page)).toBe(0);
    for (const press of ['a', 'Tab', 'a', 'Tab', 'a', 'Tab', 'a', 'ArrowDown', 'ArrowDown', 'ArrowRight', 'Backspace']) {
      await page.keyboard.press(press);
      await expectInView(page, press);
    }
  });
}

test('zooming in, changing view or coming back from the header leaves the cell in hand in view', async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 400 });
  await openSample(page);
  await page.keyboard.press('ArrowDown');
  for (let i = 0; i < 4; i++) await page.keyboard.press('a');
  for (const [width, height] of [[320, 256], [320, 200], [427, 267], [320, 200]] as const) {
    await page.setViewportSize({ width, height });
    await expectInView(page, `${width} × ${height}`);
  }
  await page.getByRole('button', { name: 'Voir toute la grille' }).click();
  await page.getByRole('button', { name: 'Voir la grille de près' }).click();
  await expectInView(page, 'another view');
  const main = page.getByRole('main');
  await main.evaluate((el) => { el.scrollTop = 0; });
  await page.keyboard.press('Escape');
  await expect(inHand(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await expectInView(page, 'back from the header');
});

test('a shared game keeps the cell in hand in view too', async ({ page }) => {
  await startMultiplayerGame(page);
  await settled(page);
  for (const [width, height] of [[640, 400], [320, 200]] as const) {
    await page.setViewportSize({ width, height });
    await expectInView(page, `${width} × ${height}`);
  }
  for (const press of ['Tab', 'Tab', 'a', 'Tab', 'Tab']) {
    await page.keyboard.press(press);
    await expectInView(page, press);
  }
});

test('the wheel scrolls a page too low for its grid, and zooms with Ctrl', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 200 });
  await openSample(page);
  const main = page.getByRole('main');
  const scale = () => gridView(page).evaluate((view) => new DOMMatrix(getComputedStyle(view.firstElementChild!).transform).a);
  await main.evaluate((el) => { el.scrollTop = 0; });
  const before = await scale();
  await page.mouse.move(160, 80);
  await page.mouse.wheel(0, 60);
  await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await scale()).toBe(before);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -60);
  await page.keyboard.up('Control');
  await expect.poll(scale).toBeGreaterThan(before);
});

test('from 1024 px the column beside the grid scrolls, never the page', async ({ page }) => {
  await page.setViewportSize({ width: 1097, height: 420 });
  await openSample(page);
  await expect(page.getByRole('main')).toHaveCSS('overflow-y', 'clip');
  await page.getByRole('button', { name: 'Signaler' }).scrollIntoViewIfNeeded();
  await expect(page.getByRole('button', { name: 'Signaler' })).toBeInViewport({ ratio: 1 });
  expect(await page.getByRole('main').evaluate((el) => el.scrollTop)).toBe(0);
});

test('Tab to « Vérifier » leaves the page in its place in a low window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 450 });
  await openGrid(page);
  const verify = page.getByRole('button', { name: 'Vérifier la grille' });
  await page.keyboard.press('Escape');
  for (let i = 0; i < 20 && !(await verify.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(verify).toBeFocused();
  const slid = await verify.evaluate((el) => { let top = 0; for (let up: Element | null = el.closest('main'); up; up = up.parentElement) top += up.scrollTop; return top; });
  expect(slid).toBe(0);
  // The foot of the column goes past the window, and what it holds must not.
  const last = page.getByRole('button', { name: 'Signaler', exact: true });
  await last.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
  const { y, height } = await boxOf(last);
  expect(y + height).toBeLessThanOrEqual(450);
});

test.describe('under a finger', () => {
  test.use(PHONE);

  for (const [name, width, height] of [['small phone', 320, 568], ['phone with its bars', 390, 560], ['phone on its side', 664, 330]] as const) {
    test(`a ${name} keeps its keys, and its page never scrolls`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openGrid(page);
      await expect(key(page, 'A')).toBeVisible();
      await expect(page.getByRole('main')).toHaveCSS('overflow-y', 'hidden');
      if (height > 400) await tapCell(wordStart(page));
      expect(await page.getByRole('main').evaluate((main) => main.scrollTop)).toBe(0);
    });
  }
});
