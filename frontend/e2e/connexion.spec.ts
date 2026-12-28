// Signing in with a code sent by e-mail (ADR-0091).
import { expect, test } from '@playwright/test';

import { answerWith, GUEST, PLAYER, signedIn } from './lib/api';
import { runAxe } from './lib/axeRun';

test('email → code → authed happy path, axe-clean on both steps', async ({ page }) => {
  await answerWith(page, [
    ...GUEST,
    { method: 'post', path: '/v1/auth/email/start', status: 202 },
    { method: 'post', path: '/v1/auth/email/verify', body: PLAYER, then: signedIn() },
  ]);
  await page.goto('/connexion?returnTo=%2Fcompte');

  // Step 1 — email.
  const email = page.getByLabel('Adresse e-mail');
  await expect(email).toBeVisible();
  await runAxe(page, '/connexion step 1 (email)');

  await email.fill('mesange@exemple.fr');
  await page.getByRole('button', { name: /Recevoir le code/i }).click();

  // Step 2 — code.
  const slots = page.locator('input[data-part="input"]');
  await expect(slots).toHaveCount(6);
  await runAxe(page, '/connexion step 2 (code)');

  for (const [index, digit] of [...'482913'].entries()) {
    await slots.nth(index).fill(digit);
  }

  // Verified → refresh flips to authed → navigate to returnTo (/compte).
  await page.waitForURL('**/compte');
  await expect(page.getByRole('main')).toContainText('mesange@exemple.fr');
  await expect(page.getByRole('button', { name: /^Se déconnecter partout/ })).toBeVisible();
});
