// What a player must always see on the grid page, whatever its look: every clue whole, the clue in hand, no page to scroll.
import { expect, test, type Page } from '@playwright/test';

import { boxOf, clueRail, openGrid, PHONE } from './lib/play';

const SCREENS = [['small phone', 320, 568], ['phone', 390, 664], ['tablet', 820, 1180], ['computer', 1440, 900]] as const;

// Backwards: the sample grid gives two clues to one word, where stepping forward would stay.
const stepClue = (page: Page) => clueRail(page).getByRole('button', { name: 'Indice précédent' }).click();

/** Clues with letters out of their cell; a pixel of slack, since scroll sizes are rounded up. */
const cutClues = (page: Page) =>
  page.locator('[data-defcell] span').filter({ hasText: /./ }).evaluateAll((spans) =>
    spans
      .filter((span) => {
        const text = span.getBoundingClientRect();
        const cell = span.closest('[data-defcell]')!.getBoundingClientRect();
        return span.scrollWidth > span.clientWidth + 1 || text.top < cell.top - 1 || text.bottom > cell.bottom + 1 || text.left < cell.left - 1 || text.right > cell.right + 1;
      })
      .map((span) => span.textContent));

/** Letter size of the smallest clue, as a share of its cell. */
const smallestClue = (page: Page) =>
  page.locator('[data-defcell] span').filter({ hasText: /./ }).evaluateAll((spans) =>
    Math.min(...spans.map((span) => parseFloat(getComputedStyle(span).fontSize) / span.closest<HTMLElement>('[data-defcell]')!.offsetWidth)));

for (const [name, width, height] of SCREENS) {
  test(`every clue is whole and the clue in hand stays in view on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGrid(page);

    expect(await page.locator('[data-defcell]').count()).toBeGreaterThan(0);
    expect(await cutClues(page)).toEqual([]);
    expect(await smallestClue(page)).toBeGreaterThan(0.1);

    await expect(clueRail(page)).toBeInViewport({ ratio: 1 });
    const overflow = await page.evaluate(() => {
      const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.scrollingElement!;
      return { across: scrollWidth - clientWidth, down: scrollHeight - clientHeight };
    });
    expect(overflow).toEqual({ across: 0, down: 0 });
  });
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the clue bar keeps its size from one clue to the next', async ({ page }) => {
    await openGrid(page);
    const { y, height } = await boxOf(clueRail(page));
    for (let step = 0; step < 8; step++) {
      await stepClue(page);
      const now = await boxOf(clueRail(page));
      expect(Math.abs(now.y - y)).toBeLessThan(1);
      expect(Math.abs(now.height - height)).toBeLessThan(1);
    }
  });

  test('moving through the clues of a zoomed grid never scrolls it out of its frame', async ({ page }) => {
    await openGrid(page);
    for (let step = 0; step < 3; step++) await clueRail(page).getByRole('button', { name: 'Zoomer', exact: true }).click();
    for (let step = 0; step < 6; step++) await stepClue(page);
    // The grid is placed by transform: a browser scroll on focus would shift it under its own edges.
    await expect.poll(() => page.locator('input:focus').evaluate((cell) => {
      let scrolled = 0;
      for (let parent = cell.parentElement; parent; parent = parent.parentElement) scrolled += Math.abs(parent.scrollLeft) + Math.abs(parent.scrollTop);
      return scrolled;
    })).toBe(0);
  });
});
