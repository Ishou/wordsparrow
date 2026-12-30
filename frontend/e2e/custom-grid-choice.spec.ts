import { expect, test, type Page } from '@playwright/test';

import { answerWith, signedIn } from './lib/api';
import { settled } from './lib/play';

const LAST = { id: '0190e3a4-7a2c-7c9e-8f12-000000000001', width: 7, height: 7, confirmWords: false, totalLetterCells: 30, createdAt: '2026-12-20T10:00:00Z' };
const LAST_ONES = '7 × 7, Vérifiés à la fin';

/** Notes at every frame what is selected on the page of the choices, when it is not what the frame before showed. */
async function watchChoices(page: Page): Promise<() => Promise<ReadonlyArray<string>>> {
  await page.addInitScript(() => {
    const seen: string[] = [];
    (window as unknown as { choices: string[] }).choices = seen;
    const look = () => {
      const tiles = [...document.querySelectorAll('main button[aria-pressed]')];
      if (location.pathname === '/sur-mesure' && tiles.length > 0) {
        const now = tiles.filter((tile) => tile.getAttribute('aria-pressed') === 'true').map((tile) => tile.lastChild?.previousSibling?.textContent).join(', ');
        if (now !== seen.at(-1)) seen.push(now);
      }
      requestAnimationFrame(look);
    };
    look();
  });
  return () => page.evaluate(() => (window as unknown as { choices: string[] }).choices);
}

const subscriber = (lateMs: number) => [...signedIn({ capabilities: ['hint', 'grilles:generate'] }), { path: '/v1/puzzles/custom', body: { items: [LAST] }, lateMs }];
const last = (page: Page) => page.getByRole('button', { name: '7 × 7', pressed: true });

test('from the home, the last choice is there from the first frame', async ({ page }) => {
  await answerWith(page, subscriber(300));
  const choices = await watchChoices(page);
  const listed = page.waitForResponse((response) => response.url().includes('/v1/puzzles/custom'));
  await page.goto('/');
  await listed;
  await settled(page);
  await page.getByRole('main').locator('a[href="/sur-mesure"]').click();
  await expect(last(page)).toBeVisible();
  await page.waitForTimeout(1300);
  expect(await choices()).toEqual([LAST_ONES]);
});

for (const [name, lateMs, expected] of [['in time', 400, LAST_ONES], ['too late', 1800, '11 × 11, Validés en direct']] as const) {
  test(`on a direct arrival, one selection only when the last choice comes ${name}`, async ({ page }) => {
    await answerWith(page, subscriber(lateMs));
    const choices = await watchChoices(page);
    await page.goto('/sur-mesure');
    await expect(page.getByRole('button', { pressed: true })).toHaveCount(2);
    await page.waitForTimeout(1500);
    expect(await choices()).toEqual(['', expected]);
  });
}
