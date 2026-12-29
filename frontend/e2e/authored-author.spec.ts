// A grid made from a player's own words, from the first letter typed to its link (ADR-0132).
import { expect, test } from '@playwright/test';

import { answerNow, GUEST, signedIn } from './lib/api';
import { checked, EXAMPLE, openAs } from './lib/authored';

const SUBSCRIBER = signedIn({ displayName: 'Camille', capabilities: ['grilles:all', 'grilles:generate'] });

test.describe('the author', () => {
  test('finds a grid again and deletes it', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/mes-grilles');
    await checked(page, 'list of grids');
    await page.getByRole('link', { name: /Léa, Licorne/ }).click();
    await checked(page, 'made grid');
    await page.getByRole('button', { name: 'Supprimer' }).click();
    const sheet = page.getByRole('alertdialog');
    await expect(sheet).toContainText('Son lien ne marchera plus');
    await sheet.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('Aucune grille pour l’instant')).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();
    await page.goto('/mes-grilles/0190e3a4-7a2c-7c9e-8f13-00000000dead');
    await expect(page.getByText('Elle a peut-être été supprimée.')).toBeVisible();
  });

  test('is the only one to see that page', async ({ page }) => {
    await openAs(page, [...GUEST, { path: '/v1/puzzles/authored', status: 401 }], `/mes-grilles/${EXAMPLE}`);
    await expect(page).toHaveURL(`/pour-toi/${EXAMPLE}`);
    await page.goto('/mes-grilles');
    await expect(page.getByRole('button', { name: 'Se connecter' })).toBeVisible();
    await checked(page, 'list of grids of a guest');
  });

  test('does not leave the words on the screen for the next player', async ({ page }) => {
    await openAs(page, SUBSCRIBER, `/mes-grilles/${EXAMPLE}`);
    await expect(page.getByRole('heading', { name: 'Ta grille est prête' })).toBeVisible();
    await page.getByRole('button', { name: 'Retour' }).or(page.getByRole('link', { name: 'Retour' })).first().click();
    await expect(page).toHaveURL('/mes-grilles');
    await answerNow(page, [{ path: '/v1/puzzles/authored', status: 401, lateMs: 1_000 }]);
    await page.evaluate((path) => { window.history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate')); }, `/mes-grilles/${EXAMPLE}`);
    await expect(page.getByText('Ouverture de la grille')).toBeVisible();
    await expect(page).toHaveURL(`/pour-toi/${EXAMPLE}`);
  });
});
