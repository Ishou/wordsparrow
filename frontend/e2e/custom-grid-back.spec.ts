import { expect, test, type Page } from '@playwright/test';

import { fr } from '../src/ui/i18n/messages.fr';
import { answerWith, GUEST, signedIn } from './lib/api';
import { ANSWERS, fillCells, letterAt, letters, settled, tapCell } from './lib/play';

const back = (page: Page) => page.getByRole('button', { name: 'Retour', exact: true }).click();

async function start(page: Page): Promise<string> {
  await expect(page).toHaveURL(/\/sur-mesure$/);
  await settled(page);
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.waitForURL(/\/play\?grille=/);
  await expect(letters(page).first()).toBeVisible();
  await settled(page);
  return page.url();
}

test('Back leaves a custom grid for the home, past the choices and the grid finished before', async ({ page }) => {
  await page.setViewportSize({ width: 420, height: 880 });
  await answerWith(page, signedIn({ capabilities: ['hint', 'grilles:generate'] }));
  await page.goto('/');
  await settled(page);
  await page.getByRole('main').locator('a[href="/sur-mesure"]').click();
  const first = await start(page);

  const last = ANSWERS.at(-1)!;
  await fillCells(page, ANSWERS.slice(0, -1));
  await tapCell(letterAt(page, last.row + 1, last.col + 1));
  await page.keyboard.press(last.letter);
  await expect(page.getByRole('heading', { name: fr['play.win.headline'] })).toBeVisible();
  // The first press while the grid blooms only skips the show.
  await settled(page);
  await page.getByRole('link', { name: 'Nouvelle grille' }).click();
  expect(await start(page)).not.toBe(first);

  await back(page);
  await expect(page).toHaveURL(/\/$/);
});

for (const [name, path] of [['Joue à l’infini', '/sur-mesure'], ['Compose ta grille', '/creer']] as const) {
  test(`the lock of « ${name} » leads a guest to what it brings and to the way in, and Back finds the home`, async ({ page }) => {
    await answerWith(page, GUEST);
    await page.goto('/');
    await settled(page);
    await page.getByRole('link', { name: new RegExp(`${name}.*réservé aux abonnés`) }).click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(page.getByRole('link', { name: 'Voir l’abonnement' })).toBeVisible();
    await page.getByRole('button', { name: 'J’ai déjà un compte' }).click();
    await expect(page.getByRole('dialog', { name }).getByRole('link', { name: 'Continuer avec Google' })).toHaveAttribute('href', new RegExp(encodeURIComponent(path)));
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.getByRole('link', { name: 'Retour', exact: true }).click();
    await expect(page).toHaveURL(/\/$/);
  });
}
