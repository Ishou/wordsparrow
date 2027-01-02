import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { ANSWERS, fillCells, GRID_ID, key, letterAt, openGrid, PHONE, settled, tapCell } from './lib/play';

test.use(PHONE);

const LAST = ANSWERS.filter(({ row, col }) => row === 11 && col >= 8).sort((a, b) => a.col - b.col);

/** What the bird did since the page was loaded. */
async function watchBird(page: Page): Promise<() => Promise<string[]>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { bird: string[] };
    seen.bird = [];
    addEventListener('animationstart', ({ animationName }) => { if (animationName.startsWith('wsBird')) seen.bird.push(animationName); }, true);
  });
  return () => page.evaluate(() => (window as unknown as { bird: string[] }).bird);
}

test('the bird flies in once a day, never on the way back', async ({ page }) => {
  await answerWith(page, GUEST);
  const bird = await watchBird(page);
  await page.goto('/');
  await expect.poll(bird).toContain('wsBirdIn');
  await settled(page);
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.arrival)).toBeUndefined();
  const flights = (await bird()).length;

  await page.getByRole('link', { name: 'Confidentialité' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  await page.goBack();
  await settled(page);
  expect(await bird()).toHaveLength(flights);

  await page.reload();
  await settled(page);
  expect(await bird()).toEqual([]);
});

test('the page answers while the bird flies', async ({ page }) => {
  await answerWith(page, GUEST);
  // Held in the air: on a slow machine it would land before the page can be pressed.
  await page.addInitScript(() => addEventListener('animationstart', ({ target, animationName }) => { if (animationName === 'wsBirdIn') (target as Element).getAnimations().forEach((flight) => flight.pause()); }, true));
  await page.goto('/');
  await page.waitForFunction(() => document.documentElement.dataset.arrival !== undefined && Object.keys(document.querySelector('#root > :not([data-prerendered])') ?? {}).some((key) => key.startsWith('__reactFiber$')));
  await page.getByRole('main').getByRole('link', { name: /jouer|commencer/i }).first().click({ noWaitAfter: true });
  await expect(page).toHaveURL(/\/play/);
});

test('the bird leaves its place to the flower of a grid just finished, once', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-11T10:00:00'));
  await answerWith(page, [...GUEST, { path: '/v1/puzzles/daily/list', body: { items: [{ id: GRID_ID, date: '2026-05-11', gridNumber: 1, difficulty: 'facile', totalLetterCells: ANSWERS.length }], hasMore: false } }]);
  const bird = await watchBird(page);
  await openGrid(page);
  await fillCells(page, ANSWERS.filter((answer) => !LAST.includes(answer)));
  await tapCell(letterAt(page, 12, LAST[0]!.col + 1));
  for (const { letter } of LAST) await key(page, letter).click();
  // The first press only shows the end of the bloom.
  await page.getByRole('dialog').getByRole('heading').first().click();
  await page.getByRole('dialog').getByRole('link', { name: 'Retour' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(bird).toEqual(['wsBirdMoves']);
  await settled(page);
  await page.locator('[data-bird]').click();
  await expect.poll(bird).toEqual(['wsBirdMoves', 'wsBirdHops']);
  await settled(page);
  await page.getByRole('link', { name: 'Confidentialité' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  await page.goBack();
  await settled(page);
  expect(await bird()).toEqual(['wsBirdMoves', 'wsBirdHops']);
});

for (const width of [320, 1280]) test(`the bird that flies in never widens the page at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.addInitScript(() => {
    const seen = Object.assign(window, { __widest: 0, __flew: false });
    const look = () => {
      const main = document.querySelector('main');
      if (main) seen.__widest = Math.max(seen.__widest, main.scrollWidth - main.clientWidth);
      if (document.querySelector('[data-bird]')?.getAnimations().length) seen.__flew = true;
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto('/');
  await settled(page);
  expect(await page.evaluate(() => { const { __widest, __flew } = window as unknown as { __widest: number; __flew: boolean }; return { widest: __widest, flew: __flew }; })).toEqual({ widest: 0, flew: true });
});
