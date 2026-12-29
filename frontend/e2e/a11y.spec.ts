// WCAG 2.2 A + AA on every kind of page, by day and at night (ADR-0050, ADR-0129).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, signedIn } from './lib/api';
import { runAxe } from './lib/axeRun';
import { startMultiplayerGame } from './lib/multiHelpers';
import { boxOf, letters, openGrid, PHONE, settled, still, tapCell, wordStart, zoomOut } from './lib/play';

const ROUTES = [
  '/', '/grilles', '/grilles/a-finir', '/grilles/multijoueur', '/play', '/reglages', '/compte', '/abonnement', '/connexion', '/sur-mesure', '/join',
  '/aide', '/a-propos', '/confidentialite', '/mentions-legales', '/conditions-abonnement', '/this-route-does-not-exist',
];

async function inAmbience(page: Page, ambience: string): Promise<void> {
  await page.addInitScript((value) => window.localStorage.setItem('wordsparrow.theme', value), ambience);
}

async function openRoute(page: Page, route: string): Promise<void> {
  await page.goto(route, { waitUntil: 'networkidle' });
  // The app mounts after network idle, so an early scan would audit an empty page.
  await expect(page).toHaveTitle(/.+/, { timeout: 15_000 });
  await expect(page.getByRole('main')).toBeVisible();
  await settled(page);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
}

for (const [ambience, theme] of [['apresMidi', 'light'], ['nuit', 'dark']] as const) {
  test.describe(`WCAG 2.2 A + AA, ${ambience}`, () => {
    test.beforeEach(({ page }) => inAmbience(page, ambience));

    for (const route of ROUTES) {
      test(`${route}`, async ({ page, isMobile }) => {
        await openRoute(page, route);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        // Cells cut by the edge of the close view count as small; the grid below is held to the 24 px of WCAG 2.5.8.
        await runAxe(page, `${ambience} ${route}`, route === '/play' && isMobile ? ['target-size'] : []);
      });
    }

    test('waiting room of a multiplayer game', async ({ page }) => {
      await startMultiplayerGame(page, { stopBeforeStart: true });
      await settled(page);
      await runAxe(page, `${ambience} waiting room`);
    });

    test.describe('on a phone', () => {
      test.use(PHONE);

      test('grid seen close, then whole, a cell in hand', async ({ page }) => {
        await openGrid(page);
        await tapCell(wordStart(page));
        await expect.poll(async () => (await boxOf(letters(page).first())).width).toBeGreaterThanOrEqual(24);
        await runAxe(page, `${ambience} close grid on a phone`, ['target-size']);
        await zoomOut(page);
        await still(page);
        await runAxe(page, `${ambience} whole grid on a phone`, ['target-size']);
      });
    });
  });
}

// The sky of the evening has its own text and button colours.
test('home in the evening', async ({ page }) => {
  await inAmbience(page, 'soir');
  await openRoute(page, '/');
  await runAxe(page, 'soir /');
});

test('contribuer', async ({ page }) => {
  await answerWith(page, signedIn({ capabilities: ['contribuer'] }));
  await openRoute(page, '/contribuer');
  await expect(page.getByTestId('rating-card')).toBeVisible();
  await settled(page);
  await runAxe(page, 'contribuer');
});
