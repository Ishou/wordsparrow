// The desktop /play grid starts right under the header and keeps the clue beside it, with nothing to scroll.
import { expect, test, devices } from '@playwright/test';

test.use({ ...devices['Desktop Chrome'] });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem('wordsparrow.tour.seen', 'true');
  });
});

test('desktop grid starts under the header with the clue beside it', async ({ page }) => {
  await page.goto('/play');
  await page.waitForSelector('[data-cell-kind="letter"]', { state: 'visible' });
  const clue = page.getByRole('group', { name: 'Définition' });
  await expect(clue).toBeVisible();

  const m = await page.evaluate(() => {
    const cells = [...document.querySelectorAll('[data-cell-kind="letter"]')].map((cell) => cell.getBoundingClientRect());
    const header = document.querySelector('#main-content header');
    const rail = document.querySelector('[role="group"][aria-label="Définition"]');
    if (!header || !rail) throw new Error('header or clue not found');
    return {
      headerBottom: header.getBoundingClientRect().bottom,
      gridTop: Math.min(...cells.map((cell) => cell.top)),
      gridRight: Math.max(...cells.map((cell) => cell.right)),
      gridBottom: Math.max(...cells.map((cell) => cell.bottom)),
      clueLeft: rail.getBoundingClientRect().left,
      clueBottom: rail.getBoundingClientRect().bottom,
      viewportHeight: window.innerHeight,
      docScrollHeight: document.documentElement.scrollHeight,
    };
  });

  expect(m.gridTop).toBeGreaterThanOrEqual(m.headerBottom);
  expect(m.gridRight).toBeLessThanOrEqual(m.clueLeft);
  expect(m.gridBottom).toBeLessThanOrEqual(m.viewportHeight);
  expect(m.clueBottom).toBeLessThanOrEqual(m.viewportHeight);
  expect(m.docScrollHeight).toBeLessThanOrEqual(m.viewportHeight + 1);
});
