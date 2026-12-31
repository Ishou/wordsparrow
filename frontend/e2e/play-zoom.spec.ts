// The close view a phone plays in, and the whole grid it can step back to.
import { expect, test, type Page } from '@playwright/test';

import { boxOf, clueCard, gridView, inHand, key, letterAt, letters, openGrid, PHONE, still, tapCell, wordStart, zoomIn, zoomOut } from './lib/play';

const width = async (page: Page) => (await boxOf(letters(page).first())).width;
const place = (page: Page) => gridView(page).evaluate((view) => (view.firstElementChild as HTMLElement).style.transform);

async function drag(page: Page, dx: number, dy: number): Promise<void> {
  const { x, y, width: w, height: h } = await boxOf(gridView(page));
  await page.mouse.move(x + w / 2, y + h / 2);
  await page.mouse.down();
  await page.mouse.move(x + w / 2 + dx, y + h / 2 + dy, { steps: 8 });
  await page.mouse.up();
}

/** The cell in hand, whole and on its own, inside what the grid shows through. */
async function expectInHandShown(page: Page): Promise<void> {
  await still(page);
  const [cell, view] = [await boxOf(inHand(page)), await boxOf(gridView(page))];
  expect(cell.x).toBeGreaterThanOrEqual(view.x);
  expect(cell.y).toBeGreaterThanOrEqual(view.y);
  expect(cell.x + cell.width).toBeLessThanOrEqual(view.x + view.width);
  expect(cell.y + cell.height).toBeLessThanOrEqual(view.y + view.height);
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the grid opens close, without showing the whole of it first', async ({ page }) => {
    await page.addInitScript(() => {
      const seen = new Set<string>();
      (window as unknown as { seen: Set<string> }).seen = seen;
      const look = () => {
        const scale = document.querySelector<HTMLElement>('div[style*="scale("]')?.style.transform.match(/scale\(.+\)/)?.[0];
        if (scale) seen.add(scale);
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await openGrid(page);
    expect(await width(page)).toBe(56);
    expect(await page.evaluate(() => [...(window as unknown as { seen: Set<string> }).seen])).toEqual(['scale(1)']);
  });

  test('the button shows the whole grid, with its clues, and comes back', async ({ page }) => {
    await openGrid(page);
    const near = await place(page);
    await zoomOut(page);
    await still(page);
    const [first, view] = [await boxOf(letterAt(page, 1, 2)), await boxOf(gridView(page))];
    const last = await boxOf(letterAt(page, 12, 15));
    expect(first.y).toBeGreaterThanOrEqual(view.y);
    expect(last.x + last.width).toBeLessThanOrEqual(view.x + view.width);
    await expect(page.locator('[data-lines^="Rang ou"]')).toBeInViewport({ ratio: 1 });
    await zoomIn(page);
    await still(page);
    expect(await place(page)).toBe(near);
  });

  test('pressing a cell of the whole grid comes close there', async ({ page }) => {
    await openGrid(page);
    await zoomOut(page);
    await still(page);
    await letterAt(page, 11, 3).locator('..').click();
    await expect(letterAt(page, 11, 3)).toBeFocused();
    await expectInHandShown(page);
    expect(await width(page)).toBe(56);
  });

  test('the grid follows the word being written, a few times only', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    const places = [await place(page)];
    for (const letter of 'ICIBAS') {
      await key(page, letter).click();
      await expectInHandShown(page);
      const now = await place(page);
      if (now !== places[places.length - 1]) places.push(now);
    }
    expect(places.length).toBeLessThanOrEqual(3);
  });

  test('erasing back to the first letter shows the clue again', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    for (const letter of 'ICIBAS') await key(page, letter).click();
    const clue = page.getByRole('group', { name: 'Grille' }).getByText('Adverbe de lieu').first();
    await still(page);
    const view = await boxOf(gridView(page));
    expect((await boxOf(clue)).x).toBeLessThan(view.x);
    for (let erased = 0; erased < 7; erased++) await key(page, 'Effacer').click();
    await expect(wordStart(page)).toBeFocused();
    await expectInHandShown(page);
    expect((await boxOf(clue)).x).toBeGreaterThanOrEqual(view.x);
  });

  test('a grid dragged away stays there until the player writes', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    const held = await inHand(page).getAttribute('aria-label');
    const before = await place(page);
    await drag(page, 150, 260);
    const dragged = await place(page);
    expect(dragged).not.toBe(before);
    await page.waitForTimeout(400);
    expect(await place(page)).toBe(dragged);
    expect(await inHand(page).getAttribute('aria-label')).toBe(held);
    await key(page, 'B').click();
    await expectInHandShown(page);
  });

  test('the first cells slide down to the thumb, and stay there to write', async ({ page }) => {
    await openGrid(page);
    const view = await boxOf(gridView(page));
    for (let times = 0; times < 6; times++) await drag(page, 180, view.height / 2 - 10);
    const cell = await boxOf(page.locator('[data-defcell]').first());
    expect(Math.abs(cell.x + cell.width / 2 - view.x - view.width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(cell.y + cell.height / 2 - view.y - view.height / 2)).toBeLessThanOrEqual(1);
    const slid = await place(page);
    // Another word in hand first, or the clue pressed next would already be the one on show.
    await letterAt(page, 1, 2).locator('..').click();
    await page.locator('[data-defcell]').first().click();
    await expect(letterAt(page, 2, 1)).toBeFocused();
    await still(page);
    expect(await place(page)).toBe(slid);
    await letterAt(page, 1, 2).locator('..').click();
    await expect(letterAt(page, 1, 2)).toBeFocused();
    await key(page, 'B').click();
    await key(page, 'Effacer').click();
    await still(page);
    expect(await place(page)).toBe(slid);
    await zoomOut(page);
    await zoomIn(page);
    await expectInHandShown(page);
    expect((await boxOf(page.locator('[data-defcell]').first())).y - view.y).toBeLessThan(20);
  });

  test('each clue chosen leads to its word', async ({ page }) => {
    await openGrid(page);
    for (let step = 0; step < 8; step++) {
      await clueCard(page).getByRole('button', { name: 'Définition précédente' }).click();
      await expectInHandShown(page);
    }
  });

  test('turning the phone and back keeps the cell in hand in view', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    const { width: w, height: h } = page.viewportSize()!;
    await page.setViewportSize({ width: w, height: h - 90 });
    await expectInHandShown(page);
    await page.setViewportSize({ width: h, height: w });
    await page.setViewportSize({ width: w, height: h });
    await expectInHandShown(page);
  });

  test('with less motion, the grid jumps', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openGrid(page);
    await zoomOut(page);
    expect(await gridView(page).evaluate((view) => view.firstElementChild!.getAnimations().length)).toBe(0);
  });
});

test.describe('on a computer', () => {
  test('a readable grid is whole, and has no other view to go to', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await openGrid(page);
    expect(await width(page)).toBeGreaterThanOrEqual(44);
    await expect(page.getByRole('button', { name: /^Voir (toute )?la grille/ })).toHaveCount(0);
    await expect(page.locator('[data-lines]').first()).toBeVisible();
  });

  test('a small window opens close, and the mouse still zooms and drags', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 768 });
    await openGrid(page);
    expect(await width(page)).toBe(56);
    const held = await inHand(page).getAttribute('aria-label');
    const before = await place(page);
    await drag(page, -120, -60);
    expect(await place(page)).not.toBe(before);
    expect(await inHand(page).getAttribute('aria-label')).toBe(held);
    await page.mouse.wheel(0, -200);
    await expect.poll(() => width(page)).toBeGreaterThan(60);
  });
});
