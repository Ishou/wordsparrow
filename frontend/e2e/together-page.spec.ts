// A guest invited by a friend must not believe they need an account (ADR-0083, ADR-0129 Words).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { PHONE, settled } from './lib/play';

const create = (page: Page) => page.getByRole('button', { name: 'Créer une partie' });

for (const [device, use] of Object.entries({ phone: PHONE, computer: { viewport: { width: 1280, height: 800 } } })) {
  test.describe(`playing together as a guest, on a ${device}`, () => {
    test.use(use);

    test.beforeEach(async ({ page }) => {
      await answerWith(page, GUEST);
      await page.goto('/');
      await settled(page);
      await page.getByRole('link', { name: device === 'phone' ? 'Joue à plusieurs' : 'Crée une partie', exact: true }).click();
      await expect(page).toHaveURL(/\/a-plusieurs$/);
      await expect(create(page)).toBeVisible();
    });

    test('joins a friend without an account, and Back goes page by page to the home', async ({ page }) => {
      const join = page.getByRole('link', { name: 'Rejoindre un ami' });
      await expect(join).toBeInViewport({ ratio: 1 });
      await join.click();
      await expect(page).toHaveURL(/\/join$/);
      await page.goBack();
      await expect(create(page)).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/:\d+\/$/);
    });

    test('signs in and comes back to the same page, where nothing is created without a press', async ({ page }) => {
      let created = 0;
      page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/v1/lobbies') created += 1; });
      await create(page).click();
      const google = page.getByRole('dialog').getByRole('link', { name: 'Continuer avec Google' });
      await expect(google).toHaveAttribute('href', new RegExp(encodeURIComponent('/a-plusieurs')));
      await answerWith(page, signedIn());
      await page.goto('/a-plusieurs');
      await expect(page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(created).toBe(0);
    });
  });
}

test.describe('playing together before anything has answered, on a phone', () => {
  test.use(PHONE);

  for (const [who, answers] of [['guest', GUEST], ['player', signedIn()]] as const) {
    test(`a ${who} can join at once, and nothing moves when the first button comes, on their next visit`, async ({ page }) => {
      // The narrowest phones, where the words of a button take two lines.
      await page.setViewportSize({ width: 320, height: 720 });
      await answerWith(page, answers);
      await page.goto('/a-plusieurs');
      await expect(page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
      await answerWith(page, answers.map((answer) => ({ ...answer, lateMs: 3000 })));
      await page.goto('/a-plusieurs');
      const join = page.getByRole('link', { name: 'Rejoindre un ami' });
      await expect(page.getByRole('status').filter({ hasText: 'Chargement…' })).toBeVisible();
      await expect(join).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => document.fonts.ready);
      // The app draws the page again over the one the build wrote.
      let before: Awaited<ReturnType<typeof join.boundingBox>> = null;
      await expect.poll(async () => { before = await join.boundingBox(); return before; }).not.toBeNull();
      await expect(page.getByRole('button', { name: 'Créer une partie' })).toBeVisible();
      expect(await join.boundingBox()).toEqual(before);
    });
  }

  test.describe('without the scripts', () => {
    test.use({ javaScriptEnabled: false });
    test('a guest already has the title and the way to join', async ({ page }) => {
      test.skip(!process.env.E2E_BUILT_SITE, 'the pages are written by the build');
      await page.goto('/a-plusieurs');
      await expect(page.getByRole('heading', { level: 1, name: 'Joue à plusieurs' })).toBeVisible();
      await page.getByRole('link', { name: 'Rejoindre un ami' }).click();
      await expect(page).toHaveURL(/\/join$/);
    });
  });

  for (const [way, leave, there] of [
    ['Back', (page: Page) => page.getByRole('link', { name: 'Retour' }).click(), /:\d+\/$/],
    ['the way to join a friend', (page: Page) => page.getByRole('link', { name: /Rejoindre un ami/ }).click(), /\/join$/],
  ] as const) {
    test(`a player who leaves by ${way} while a game is being created stays where they went`, async ({ page }) => {
      await answerWith(page, [...signedIn(), { method: 'post', path: '/v1/lobbies', lateMs: 4000 }]);
      await page.goto('/a-plusieurs');
      const answered = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === '/v1/lobbies');
      await page.getByRole('button', { name: 'Créer une partie' }).click();
      await expect(page.getByRole('button', { name: 'Création…' })).toBeVisible();
      await leave(page);
      await expect(page).toHaveURL(there);
      await answered;
      await page.waitForTimeout(1000);
      await expect(page).toHaveURL(there);
    });
  }
});
