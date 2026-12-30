import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';

const sky = (page: Page) => page.evaluate(() => ({ ...document.documentElement.dataset }));
const systemBar = (page: Page) => page.locator('meta[name="theme-color"]').getAttribute('content');

/** As a guest: the settings of a signed-in player new to this browser rise once their name is known, even under a click. */
async function openSettings(page: Page): Promise<void> {
  await answerWith(page, GUEST);
  await page.goto('/reglages');
}

test('the ambience picked in the settings colours the site at once and is still there next time', async ({ page }) => {
  await openSettings(page);
  const night = page.getByRole('radiogroup', { name: 'Ambiance' }).getByRole('radio', { name: 'Nuit' });
  await expect(night).toBeAttached();
  const day = await systemBar(page);
  await night.check({ force: true });
  await expect.poll(() => sky(page)).toMatchObject({ ambiance: 'nuit', theme: 'dark' });
  const dark = await systemBar(page);
  expect(dark).not.toBe(day);

  await page.goto('/play');
  await expect(page.getByRole('main')).toBeVisible();
  expect(await sky(page)).toMatchObject({ ambiance: 'nuit', theme: 'dark' });
  expect(await systemBar(page)).toBe(dark);
});

test('one body sets while the other rises, and a second pick in the middle is not lost', async ({ page }) => {
  await page.addInitScript(() => window.localStorage.setItem('wordsparrow.theme', 'matin'));
  await openSettings(page);
  const pick = (name: string) => page.getByRole('radiogroup', { name: 'Ambiance' }).getByRole('radio', { name });
  await pick('Nuit').check({ force: true });
  const moving = () => page.evaluate(() => document.getAnimations().map((animation) => (animation as CSSAnimation).animationName).filter((name) => name?.startsWith('sky-body')).sort());
  await expect.poll(moving).toEqual(['sky-body-rises', 'sky-body-sets']);
  await pick('Soir').click({ force: true });
  await expect.poll(() => sky(page)).toMatchObject({ ambiance: 'soir', theme: 'light' });
  await expect(pick('Soir')).toBeChecked();
  await expect.poll(moving).toEqual([]);
});

for (const [hour, ambience] of [['08', 'matin'], ['14', 'apresMidi'], ['20', 'soir'], ['23', 'nuit']] as const) {
  test(`without a choice, the sky follows the hour: ${ambience} at ${hour}:00`, async ({ page }) => {
    await page.clock.setFixedTime(new Date(`2026-05-11T${hour}:00:00`));
    await page.addInitScript(() => window.localStorage.removeItem('wordsparrow.theme'));
    await page.goto('/');
    await expect(page.getByRole('main')).toBeVisible();
    expect(await sky(page)).toMatchObject({ ambiance: ambience });
  });
}
