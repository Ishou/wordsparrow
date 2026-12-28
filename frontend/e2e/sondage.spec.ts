import { expect, test } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';

test('a contributor rates a clue and gets the next one', async ({ page }) => {
  await answerWith(page, signedIn({ capabilities: ['contribuer'] }));
  await page.goto('/contribuer');
  await expect(page.getByTestId('rating-card')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'AUTOMNE' })).toBeVisible();

  await page.locator('[data-verdict="GOOD"]').click();
  await expect(page.getByRole('heading', { name: 'SOURIS' })).toBeVisible();
  await expect(page.getByTestId('stat-rated')).toHaveText('1');
});

test('without the right to contribute, the page does not exist', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.goto('/contribuer');
  await expect(page.getByRole('heading', { level: 1, name: /envolée/ })).toBeVisible();
  await expect(page.getByTestId('rating-card')).toHaveCount(0);
});
