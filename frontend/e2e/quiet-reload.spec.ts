// A page loaded again on a grid, by a new version, by the player or by a phone that had closed it, shows the grid as it was.
import { expect, test, type Page } from '@playwright/test';

import { EXAMPLE } from './lib/authored';
import { boxOf, clueCard, gridView, inHand, key, letterAt, letters, openGrid, PHONE, placesTaken, settled, still, tapCell, watchPlaces, zoomOut } from './lib/play';

const COMPUTER = { viewport: { width: 1280, height: 480 } };
const DEVICES = [['a phone', PHONE], ['a computer', COMPUTER]] as const;

// A grid another player made, where each cell belongs to a word, as in every real one.
async function openSample(page: Page) {
  await page.goto(`/pour-toi/${EXAMPLE}`);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await expect(letters(page).first()).toBeAttached();
  await settled(page);
}

async function seen(page: Page) {
  await still(page);
  await settled(page);
  // Taken first: a screenshot may scroll the page.
  const picture = (await gridView(page).screenshot({ animations: 'disabled' })).toString('base64');
  return {
    cell: await inHand(page).getAttribute('aria-label'),
    clue: await clueCard(page).innerText(),
    place: await gridView(page).evaluate((view) => getComputedStyle(view.firstElementChild!).transform),
    scroll: await page.locator('[data-page-scroll]').evaluate((scroller) => scroller.scrollTop),
    picture,
  };
}

/** Compared at a quarter of their size: a grid that has just moved smooths its letters another way. */
const differentPixels = (page: Page, ...pictures: [string, string]) => page.evaluate(async (sources) => {
  const [a, b] = await Promise.all(sources.map(async (source) => {
    const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${source}`)).blob());
    const canvas = new OffscreenCanvas(drawn.width / 4, drawn.height / 4).getContext('2d')!;
    canvas.imageSmoothingQuality = 'high';
    canvas.drawImage(drawn, 0, 0, canvas.canvas.width, canvas.canvas.height);
    return canvas.getImageData(0, 0, canvas.canvas.width, canvas.canvas.height).data;
  }));
  return a!.length === b!.length ? a!.filter((shade, i) => Math.abs(shade - b![i]!) > 48).length : -1;
}, pictures);

async function drag(page: Page, by: { readonly x: number; readonly y: number }) {
  const { x, y, width, height } = await boxOf(gridView(page));
  await page.mouse.move(x + width / 2, y + height / 2);
  await page.mouse.down();
  await page.mouse.move(x + width / 2 + by.x, y + height / 2 + by.y, { steps: 4 });
  await page.mouse.up();
  // The grid settles on whole pixels a moment after a gesture.
  await page.waitForTimeout(400);
}

/** The cell in hand is neither the last one written, nor in its word, nor where the grid would open. */
async function playALittle(page: Page) {
  await tapCell(letterAt(page, 5, 4));
  for (const letter of 'ab') await page.keyboard.press(letter);
  await expect(letterAt(page, 5, 4)).toHaveValue('A');
  await tapCell(letterAt(page, 8, 6));
}

async function expectTheSame(page: Page) {
  const before = await seen(page);
  await page.reload();
  await expect(inHand(page)).toBeVisible();
  const { picture, ...after } = await seen(page);
  const { picture: pictureBefore, ...told } = before;
  expect(after).toEqual(told);
  // Edges alone may differ, by two points at most: a letter or a clue gone makes six of them.
  expect(await differentPixels(page, picture, pictureBefore)).toBeLessThanOrEqual(6);
  // From its first frame on.
  expect(await placesTaken(page)).toEqual([before.place]);
}

for (const [device, context] of DEVICES) {
  test(`a reload in the middle of a grid changes nothing on ${device}`, async ({ browser }) => {
    const page = await (await browser.newContext(context)).newPage();
    await watchPlaces(page);
    await openSample(page);
    await playALittle(page);
    await drag(page, { x: -70, y: -50 });
    await expectTheSame(page);

    // Past the edge of the grid too, where a hand left empty space.
    for (let times = 0; times < 4; times++) await drag(page, { x: 150, y: 130 });
    expect((await boxOf(page.locator('[data-defcell]').first())).x - (await boxOf(gridView(page))).x).toBeGreaterThan(100);
    await expectTheSame(page);

    await zoomOut(page);
    await expectTheSame(page);
    await expect(page.getByRole('button', { name: 'Voir la grille de près' })).toBeVisible();

    // The next letter goes where the player was.
    const cell = inHand(page);
    const label = (await cell.getAttribute('aria-label'))!;
    await page.keyboard.press('e');
    await expect(page.getByRole('textbox', { name: label, exact: true })).toHaveValue('E');
    await page.context().close();
  });
}

test('a page that scrolls comes back at the same height', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 200 } })).newPage();
  await openSample(page);
  await tapCell(letterAt(page, 5, 4));
  const scroller = page.locator('[data-page-scroll]');
  await scroller.evaluate((el) => { el.scrollTop = 40; });
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(40);
  const { picture: _, ...before } = await seen(page);
  await page.reload();
  await expect(inHand(page)).toBeVisible();
  expect(await seen(page)).toMatchObject(before);
  await page.context().close();
});

test('a phone turned while the page was away shows the same cell', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await openSample(page);
  await playALittle(page);
  const cell = await inHand(page).getAttribute('aria-label');
  // As a phone does: the page is put away upright, and loaded again on its side.
  await page.goto('about:blank');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.goto(`/pour-toi/${EXAMPLE}`);
  await expect(inHand(page)).toBeVisible();
  await settled(page);
  expect(await inHand(page).getAttribute('aria-label')).toBe(cell);
  const [grid, held] = [await boxOf(gridView(page)), await boxOf(inHand(page))];
  expect(held.x).toBeGreaterThanOrEqual(grid.x - 1);
  expect(held.x + held.width).toBeLessThanOrEqual(grid.x + grid.width + 1);
  expect(held.y).toBeGreaterThanOrEqual(grid.y - 1);
  expect(held.y + held.height).toBeLessThanOrEqual(grid.y + grid.height + 1);
  await page.context().close();
});

test('coming to the grid from the home opens it as before, on the word written last', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await openGrid(page);
  await tapCell(letterAt(page, 12, 12));
  const away = await inHand(page).getAttribute('aria-label');
  await page.goto('/');
  await settled(page);
  await page.locator('a[href="/play"]').first().click();
  await expect(key(page, 'A')).toBeVisible();
  await settled(page);
  expect(await inHand(page).getAttribute('aria-label')).not.toBe(away);
  await page.context().close();
});
