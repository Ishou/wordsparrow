import { expect, test } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { boxOf, gridView, inHand, key, letters, PHONE, settled, still } from './lib/play';
import { placeRacers, raceTrack, startRace } from './lib/race';

const RACERS = [{ percent: 40 }, { percent: 80 }, { percent: 98 }];

test.describe('a race on a phone', () => {
  test.use(PHONE);

  test('drops the keys before zero, then has the first cell in hand', async ({ page }) => {
    await startRace(page, 2);
    await expect(page.getByText('La même grille pour chacun')).toBeVisible();
    const middle = async (role: 'heading' | 'button', name: string) => boxOf(page.getByRole(role, { name, exact: true })).then(({ y, height }) => y + height / 2);
    expect(Math.abs((await middle('heading', 'Course')) - (await middle('button', 'Retour')))).toBeLessThan(1);
    await page.keyboard.press('d');
    await expect(letters(page)).toHaveCount(0);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    await expect(letters(page).first()).toBeFocused();
    await key(page, 'D').click();
    await expect(letters(page).first()).toHaveValue('D');
  });

  test('moves nothing of the grid when somebody advances, then wins', async ({ page }) => {
    await startRace(page, 2);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    await settled(page);
    await still(page);
    const stage = gridView(page).locator('> div').first();
    const before = { view: await boxOf(gridView(page)), stage: await stage.getAttribute('style'), cell: await inHand(page).getAttribute('aria-label') };
    await placeRacers(page, RACERS);
    await expect(raceTrack(page)).toHaveAccessibleName(/place [12], [89]\d/);
    await expect(page.getByText('a gagné. Tu peux finir ta grille.')).toBeVisible({ timeout: 10_000 });
    expect({ view: await boxOf(gridView(page)), stage: await stage.getAttribute('style'), cell: await inHand(page).getAttribute('aria-label') }).toEqual(before);
    await runAxe(page, 'race won by another');

    await key(page, 'D').click();
    await page.getByRole('button', { name: 'Voir le résultat' }).click();
    await page.getByRole('button', { name: 'Finir ma grille' }).click();
    await expect(letters(page).first()).toHaveValue('D');
    await expect(letters(page).nth(1)).toBeFocused();
  });
});
