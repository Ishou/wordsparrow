import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { settled } from './lib/play';

const toggle = (page: Page) => page.getByRole('switch', { name: 'Réduire les animations' });
/** In milliseconds: the built site writes 220ms as .22s. */
const passage = (page: Page) => page.evaluate(() => {
  const value = getComputedStyle(document.documentElement).getPropertyValue('--durations-passage').trim();
  return Math.round(parseFloat(value) * (value.endsWith('ms') ? 1 : 1000));
});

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
  expect(await passage(page)).toBe(220);
  await page.getByText('Réduire les animations').click();
  await expect(toggle(page)).toBeChecked();
  expect(await passage(page)).toBe(1);

  await page.goto('/');
  await settled(page);
  expect(await page.evaluate(() => document.documentElement.dataset.arrival)).toBeUndefined();
  expect(await page.title()).not.toBe('the bird flew in');

  await page.goto('/reglages');
  await settled(page);
  await page.getByText('Réduire les animations').click();
  await expect(toggle(page)).not.toBeChecked();
  expect(await passage(page)).toBe(220);
});

test('a player can have the animations back on a device that asks for less', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/reglages');
  await settled(page);
  await expect(toggle(page)).toBeChecked();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await expect(toggle(page)).not.toBeChecked();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(toggle(page)).toBeChecked();

  await page.getByText('Réduire les animations').click();
  await expect(toggle(page)).not.toBeChecked();
  expect(await passage(page)).toBe(220);
  await page.goto('/');
  expect(await page.evaluate(() => document.documentElement.dataset.motion)).toBe('full');
  // Today's flourish is decided before the app starts.
  expect(await page.evaluate(() => localStorage.getItem('wordsparrow.arrival'))).not.toBeNull();
  expect(await passage(page)).toBe(220);
});

for (const path of ['/', '/grilles', '/play']) {
  test(`${path} moves by choice exactly as on a device that asks for the same`, async ({ page }) => {
    await answerWith(page, GUEST);
    await page.goto(path);
    await settled(page);
    const as = async (device: 'reduce' | 'no-preference', choice?: 'reduced' | 'full') => {
      await page.emulateMedia({ reducedMotion: device });
      await page.evaluate((chosen) => {
        if (chosen) document.documentElement.dataset.motion = chosen;
        else delete document.documentElement.dataset.motion;
      }, choice);
      return moves(page);
    };
    // Again if the page was still filling up between two readings.
    await expect(async () => {
      const free = await as('no-preference');
      const less = await as('reduce');
      expect(less).not.toEqual(free);
      expect(await as('no-preference', 'reduced')).toEqual(less);
      expect(await as('reduce', 'full')).toEqual(free);
    }).toPass({ timeout: 20_000 });
  });
}
