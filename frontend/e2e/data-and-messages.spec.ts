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

test('what was waited for comes in where its placeholder breathed', async ({ page }) => {
  await answerWith(page, [who, { ...account, late: 800 }]);
  const started = await watchAnimations(page);
  await page.goto('/compte');
  const mail = page.getByText('mesange@exemple.fr');
  await expect.poll(() => started('wsBreathe')).toBeGreaterThan(0);
  await expect(mail).toBeVisible();
  await expect.poll(() => started('wsAppear')).toBe(2);
});

test('the home is there at once when come back to', async ({ page }) => {
  await answerWith(page, GUEST);
  const started = await watchAnimations(page);
  await page.goto('/');
  await settled(page);
  await page.getByRole('link', { name: 'Confidentialité' }).click();
  await expect(page.getByRole('heading', { level: 1, name: /confidentialité/i })).toBeVisible();
  const before = await started('wsAppear');
  await page.goBack();
  await settled(page);
  expect(await started('wsAppear')).toBe(before);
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
