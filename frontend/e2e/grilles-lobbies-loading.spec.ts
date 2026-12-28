import { expect, test } from '@playwright/test';

import { answerWith } from './lib/api';

test('« Tes parties » says it is loading, never that there is no game, while the games are on their way', async ({ page }) => {
  await answerWith(page, [{ path: '/v1/sessions/:sessionId/lobbies', pending: true }, { path: '/v1/users/me/lobbies', pending: true }]);
  await page.goto('/grilles/multijoueur');

  await expect(page.getByLabel('Chargement des parties')).toBeVisible();
  await expect(page.getByText('La même grille, à deux ou jusqu’à huit.')).toBeHidden();
});
