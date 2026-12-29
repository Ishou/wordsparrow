import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { settled } from './lib/play';

const toggle = (page: Page) => page.getByRole('switch', { name: 'Réduire les animations' });
const passage = (page: Page) => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--durations-passage').trim());

/** How everything on the page may move, whether it does or not. */
const moves = (page: Page) => page.evaluate(() => [...document.querySelectorAll('body *')].flatMap((element) =>
  [undefined, '::before', '::after'].map((part) => {
    const { animationName, animationDuration, transitionProperty, transitionDuration } = getComputedStyle(element, part);
    return [element.tagName, part, animationName, animationDuration, transitionProperty, transitionDuration].join(' ');
  })));

test('the choice of the player applies at once, and before the next page is drawn', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.addInitScript(() => addEventListener('animationstart', ({ animationName }) => { if (animationName === 'wsBirdIn') document.title = 'the bird flew in'; }, true));
  await page.goto('/reglages');
  await settled(page);
  expect(await passage(page)).toBe('220ms');
  await page.getByText('Réduire les animations').click();
  await expect(toggle(page)).toBeChecked();
  expect(await passage(page)).toMatch(/^(1ms|\.001s)$/);

  await page.goto('/');
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.dataset.arrival)).toBeUndefined();
  expect(await page.title()).not.toBe('the bird flew in');

  await page.goto('/reglages');
  await settled(page);
  await page.getByText('Réduire les animations').click();
  await expect(toggle(page)).not.toBeChecked();
  expect(await passage(page)).toBe('220ms');
});

test('a device that already asks for it leaves nothing to choose', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/reglages');
  await settled(page);
  await expect(toggle(page)).toBeChecked();
  await expect(toggle(page)).toBeDisabled();
  await expect(page.getByText('Ton appareil le demande déjà')).toBeVisible();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(toggle(page)).toBeEnabled();
  await expect(toggle(page)).not.toBeChecked();
});

for (const path of ['/', '/grilles', '/play']) {
  test(`${path} moves as little by choice as when the device asks`, async ({ page }) => {
    await answerWith(page, GUEST);
    await page.goto(path);
    await settled(page);
    // Again if the page was still filling up between two readings.
    await expect(async () => {
      const free = await moves(page);
      await page.emulateMedia({ reducedMotion: 'reduce' });
      const asked = await moves(page);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      await page.evaluate(() => { document.documentElement.dataset.motion = 'reduced'; });
      const chosen = await moves(page);
      await page.evaluate(() => { delete document.documentElement.dataset.motion; });
      expect(chosen).toEqual(asked);
      expect(chosen).not.toEqual(free);
    }).toPass({ timeout: 20_000 });
  });
}
