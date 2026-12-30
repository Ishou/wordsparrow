import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn, type Answer } from './lib/api';
import { letters, openGrid } from './lib/play';

const signedOut = (method: Answer['method'], path: string): Answer => ({ method, path, status: 204, then: GUEST });
const space = (page: Page, name: string) => page.getByRole('link', { name: `Ton espace, ${name}` });
const guestSpace = (page: Page) => page.getByRole('link', { name: 'Ton espace et tes réglages' });

test('a guest signs in through a link that brings them back where they were', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.goto('/compte');
  await page.getByRole('button', { name: 'Se connecter' }).click();

  // A real link: the browser has to follow the redirects itself to accept the session cookie.
  const google = page.getByRole('dialog').getByRole('link', { name: 'Continuer avec Google' });
  const url = new URL((await google.getAttribute('href'))!);
  expect(url.pathname).toBe('/v1/auth/google/login');
  expect(url.searchParams.get('return_to')).toBe(page.url());
});

test('the home page leads a signed-in player to their account', async ({ page }) => {
  await answerWith(page, signedIn());
  await page.goto('/');
  await space(page, 'Mésange 12').click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mésange 12' })).toBeVisible();
  await page.getByRole('main').getByRole('link', { name: /^Compte/ }).click();
  await expect(page).toHaveURL(/\/compte$/);
  const connection = page.locator('section', { has: page.getByRole('heading', { name: 'Connexion' }) });
  await expect(connection.getByRole('listitem').filter({ hasText: 'Google' })).toContainText('Compte connecté');
  await expect(connection).toContainText('mesange@exemple.fr');
});

test('a new pseudonym shows on the account and on the home page', async ({ page }) => {
  await answerWith(page, [...signedIn(), { method: 'patch', path: '/v1/users/me', status: 204, then: signedIn({ displayName: 'Zèbre' }) }]);
  await page.goto('/');
  await space(page, 'Mésange 12').click();

  await page.getByRole('button', { name: 'Modifier le pseudo' }).click();
  const field = page.getByRole('textbox', { name: 'Pseudo' });
  await expect(field).toHaveValue('Mésange 12');
  await field.fill('');
  await expect(page.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
  await field.fill('Zèbre');
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('heading', { name: 'Zèbre' })).toBeVisible();

  await page.getByRole('link', { name: 'WordSparrow, accueil' }).or(page.getByRole('link', { name: 'Retour' })).first().click();
  await expect(space(page, 'Zèbre')).toBeVisible();
});

test('a refused pseudonym says so and keeps what was typed', async ({ page }) => {
  await answerWith(page, [...signedIn(), { method: 'patch', path: '/v1/users/me', status: 400, body: { type: 'about:blank', title: 'invalid-display-name', status: 400 } }]);
  await page.goto('/reglages');
  await page.getByRole('button', { name: 'Modifier le pseudo' }).click();
  const field = page.getByRole('textbox', { name: 'Pseudo' });
  await field.fill('x'.repeat(40));
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('alert')).toHaveText('Ce pseudo n’est pas valide.');
  await expect(field).toHaveValue('x'.repeat(40));
});

test('signing out gives the guest page back', async ({ page }) => {
  await answerWith(page, [...signedIn(), signedOut('post', '/v1/auth/logout')]);
  await page.goto('/reglages');
  await page.getByRole('button', { name: 'Se déconnecter', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
});

async function erase(page: Page): Promise<void> {
  await page.goto('/compte');
  await page.getByRole('button', { name: 'Effacer mes données' }).click();
  const sheet = page.getByRole('dialog', { name: 'Effacer tes données' });
  const confirm = sheet.getByRole('button', { name: 'Effacer définitivement' });
  const proof = sheet.getByRole('textbox', { name: 'Ton pseudo' });
  await expect(confirm).toBeDisabled();
  await proof.fill('Mésange');
  await expect(confirm).toBeDisabled();
  await proof.fill('Mésange 12');
  await confirm.click();
}

test('erasing the account takes the pseudonym as proof, then goes back to a guest’s home', async ({ page }) => {
  await answerWith(page, [...signedIn(), signedOut('delete', '/v1/users/me')]);
  await erase(page);

  await expect(page).toHaveURL(/\/$/);
  await expect(guestSpace(page)).toBeVisible();
});

test('erasing the account empties the device, and the grid open in another tab', async ({ context, page }) => {
  const grid = await context.newPage();
  await answerWith(grid, signedIn());
  await openGrid(grid);
  await letters(grid).first().fill('A');
  const session = await grid.evaluate(() => localStorage.getItem('bliss.session.id')!);
  const stored = () => page.evaluate((id) => Object.keys(localStorage).filter((key) => key.includes(id)), session);

  await answerWith(page, [...signedIn(), signedOut('delete', '/v1/users/me')]);
  await page.goto('/compte');
  expect(await stored()).not.toEqual([]);
  const reloaded = grid.waitForEvent('load');
  await erase(page);
  await expect(guestSpace(page)).toBeVisible();

  await reloaded;
  await expect(letters(grid).first()).toHaveValue('');
  expect(await stored()).toEqual([]);
});
