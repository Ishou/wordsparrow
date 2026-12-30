import { expect, test } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';

test('the page of all that was begun shows the grids, and says that the games are on their way', async ({ page }) => {
  await become(page, { ...PERSONAS['regular-guest'], past: [40] }, 'apresMidi');
  await page.addInitScript(() => {
    const send = window.fetch;
    window.fetch = (input, init) => (String(input instanceof Request ? input.url : input).includes('/lobbies') ? new Promise(() => {}) : send(input, init));
  });
  await page.goto('/grilles/en-cours');

  await expect(page.getByText('Chargement des grilles')).toBeVisible();
  await expect(page.getByText('Chargement des parties')).toBeVisible();
  await expect(page.getByRole('main').getByRole('listitem')).toHaveCount(1);
  await expect(page.getByText('Aucune grille en cours')).toBeHidden();
});
