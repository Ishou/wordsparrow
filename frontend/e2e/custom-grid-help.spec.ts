import { expect, test, type Page } from '@playwright/test';

import { answerNow, answerWith, signedIn } from './lib/api';
import { letters, PHONE, settled } from './lib/play';

test.use(PHONE);

async function start(page: Page) {
  await answerWith(page, signedIn({ capabilities: ['hint', 'grilles:generate'] }));
  await page.goto('/sur-mesure');
  await settled(page);
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.waitForURL(/\/play\?grille=/);
  await expect(letters(page).first()).toBeVisible();
  await settled(page);
}

async function askForALetter(page: Page) {
  await page.getByRole('button', { name: 'Révéler', exact: true }).click();
  await page.getByRole('button', { name: 'Une lettre' }).click();
}

test('the owner of a custom grid gets a letter, with the cursor on it', async ({ page }) => {
  await start(page);
  await askForALetter(page);
  const revealed = page.getByRole('textbox', { name: /lettre révélée$/ });
  await expect(revealed).toHaveCount(1);
  await expect(revealed).toBeFocused();
});

test('a session that has ended leads to the way back in, and closing it leaves the grid to play', async ({ page }) => {
  await start(page);
  await answerNow(page, [{ path: '/v1/puzzles/custom/:puzzleId/solution', status: 401 }]);
  await askForALetter(page);
  const signIn = page.getByRole('dialog', { name: 'Connecte-toi pour avoir de l’aide' });
  await expect(signIn).toBeVisible();
  await settled(page);
  await expect(signIn.locator(':focus')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(letters(page).first()).toBeVisible();
});
