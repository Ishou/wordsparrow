import { expect, test } from '@playwright/test';

import { runAxe } from './lib/axeRun';

const ROUTES = ['/', '/grilles', '/play', '/reglages', '/compte', '/abonnement', '/aide', '/connexion', '/sur-mesure'];

test.describe('WCAG 2.2 A + AA at night (ADR-0129)', () => {
  for (const route of ROUTES) {
    test(`night colours on ${route}`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.addInitScript(() => {
        window.localStorage.setItem('wordsparrow.tour.seen', 'true');
        window.localStorage.setItem('bliss.theme', 'sombre');
      });
      await page.goto(route, { waitUntil: 'networkidle' });
      // The app mounts after network idle, so an early scan would audit an empty page.
      await expect(page).toHaveTitle(/.+/);
      await expect(page.locator('#root main').first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await runAxe(page, `night ${route}`);
    });
  }
});
