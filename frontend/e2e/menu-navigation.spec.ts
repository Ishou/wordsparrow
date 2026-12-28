// Regression: the menu-sheet Back-dismiss sentinel must not undo a forward navigation (cold-client bounce bug).
import { expect, test, type Page } from '@playwright/test';

async function openMenu(page: Page) {
  // The grid's page is the last with a menu; its first cell takes the focus on arrival, which would close a menu opened before.
  await page.goto('/play');
  await expect(page.getByRole('textbox').and(page.locator(':focus'))).toBeVisible();
  // The button has another name on a phone.
  await page.getByRole('button', { name: /^(Ouvrir le menu|Réglages)$/ }).click();
}

test.beforeEach(async ({ page }) => {
  // Skip the first-run SoloTour so the menu button is reachable.
  await page.addInitScript(() => {
    window.localStorage.setItem('wordsparrow.tour.seen', 'true');
  });
});

test('menu → Réglages lands on /reglages, not back on the page it was opened from', async ({ page }) => {
  await openMenu(page);
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: 'Réglages' }).click();
  await expect(page).toHaveURL(/\/reglages$/);
  await expect(page.getByRole('heading', { level: 2, name: 'Réglages' })).toBeVisible();
});

test('menu → Mon compte lands on /compte, not back on the page it was opened from', async ({ page }) => {
  await openMenu(page);
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/compte$/);
});

test('browser Back closes the menu without leaving the page', async ({ page }) => {
  await openMenu(page);
  const menu = page.getByRole('dialog', { name: 'Menu' });
  await expect(menu).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/play$/);
  await expect(menu).toBeHidden();
});

test('the guest header lines up with the other menu rows', async ({ page }) => {
  // The mock API always answers as signed in, from a service worker that page.route can't override.
  await page.addInitScript(() => {
    const realFetch = window.fetch;
    window.fetch = (input, init) =>
      (input instanceof Request ? input.url : String(input)).endsWith('/v1/auth/whoami')
        ? Promise.resolve(new Response(null, { status: 401 }))
        : realFetch(input, init);
  });
  await openMenu(page);
  const menu = page.getByRole('dialog', { name: 'Menu' });
  const guest = menu.getByRole('button', { name: 'Invité' });
  const row = menu.getByRole('button', { name: 'Réglages' });
  await expect(guest).toHaveCSS('text-align', 'left');
  expect((await guest.boundingBox())?.width).toBe((await row.boundingBox())?.width);
});
