import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn, type Answer } from './lib/api';
import { PHONE, settled } from './lib/play';

test.use(PHONE);

/** Animations started since the site was opened, by name. */
async function watchAnimations(page: Page): Promise<(name: string) => Promise<number>> {
  await page.addInitScript(() => {
    const seen = window as unknown as { started: string[] };
    seen.started = [];
    addEventListener('animationstart', (event) => { seen.started.push(event.animationName); }, true);
  });
  return (name) => page.evaluate((wanted) => (window as unknown as { started: string[] }).started.filter((started) => started === wanted).length, name);
}

const [who, account] = signedIn() as [Answer, Answer];

const GRIDS = {
  items: ['2026-05-11', '2026-05-10', '2026-05-09'].map((date, i) => ({ id: `00000000-0000-7000-8000-00000000000${3 - i}`, date, gridNumber: 3 - i, difficulty: 'facile', totalLetterCells: 28 })),
  hasMore: false,
};

test('what was waited for comes in where its placeholder breathed', async ({ page }) => {
  await answerWith(page, [who, { ...account, lateMs: 800 }]);
  const started = await watchAnimations(page);
  await page.goto('/compte');
  const mail = page.getByText('mesange@exemple.fr');
  await expect.poll(() => started('wsBreathe')).toBeGreaterThan(0);
  await expect(mail).toBeVisible();
  await expect.poll(() => started('wsAppear')).toBe(2);
});

test('the home is there at once when come back to', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-05-11T10:00:00'));
  await answerWith(page, [who, account, { path: '/v1/puzzles/daily/list', body: GRIDS, lateMs: 800 }]);
  const started = await watchAnimations(page);
  await page.goto('/');
  await expect.poll(() => started('wsAppear')).toBeGreaterThan(0);
  await settled(page);
  await page.getByRole('link', { name: 'Confidentialité' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  const before = await started('wsAppear');
  await page.goBack();
  await settled(page);
  expect(await started('wsAppear')).toBe(before);
});

test('a card waiting for its words keeps the ones it has', async ({ page }) => {
  await answerWith(page, [...signedIn({ capabilities: ['billing:subscribe', 'grilles:all'] }), { path: '/v1/subscription', body: { tier: 'subscriber', status: 'active', periodEnd: '2026-08-01T00:00:00Z' }, lateMs: 1500 }, { path: '/v1/receipts', pending: true }]);
  const started = await watchAnimations(page);
  await page.goto('/abonnement');
  await expect.poll(() => started('wsBreathe')).toBeGreaterThan(0);
  await page.waitForTimeout(400);
  expect(await started('wsAppear')).toBe(0);
  await expect.poll(() => started('wsAppear')).toBeGreaterThan(0);
});

test('nothing moves on the settings of a guest already known', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('wordsparrow.signedInAs', ''));
  await answerWith(page, GUEST.map((answer) => ({ ...answer, lateMs: 600 })));
  const started = await watchAnimations(page);
  await page.goto('/reglages');
  await settled(page);
  await page.waitForTimeout(900);
  expect(await started('wsAppear')).toBe(0);
});

test('a message rises, then goes away', async ({ page }) => {
  await answerWith(page, [who, { path: '/v1/users/me', status: 500 }]);
  const started = await watchAnimations(page);
  await page.goto('/compte');
  const message = page.getByTestId('toast');
  await expect(message).toBeVisible();
  await expect.poll(() => started('wsMessageUp')).toBe(1);
  await message.getByRole('button', { name: 'Fermer' }).click();
  await expect(message).toHaveCount(0);
  expect(await started('wsMessageDown')).toBe(1);
});
