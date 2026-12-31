import { expect, test, type Page } from '@playwright/test';

import { openGrid, PHONE, tapCell, wordStart } from './lib/play';

const reportSheet = (page: Page) => page.getByRole('dialog', { name: 'Signaler cette définition' });

test.describe('on a phone, from the menu', () => {
  test.use(PHONE);

  async function openMenu(page: Page) {
    await openGrid(page);
    await tapCell(wordStart(page));
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    const menu = page.getByRole('dialog', { name: 'Options de la grille' });
    await expect(menu).toBeVisible();
    return menu;
  }

  test('the rules open, and Back returns to the grid', async ({ page }) => {
    const menu = await openMenu(page);
    await expect(menu.getByRole('listitem').first()).toHaveText('Comment on joue');
    await menu.getByRole('link', { name: 'Comment on joue' }).click();
    await expect(page).toHaveURL(/\/aide$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/play$/);
    await expect(wordStart(page)).toBeVisible();
  });

  test('closing it gives the cursor back to the cell', async ({ page }) => {
    const menu = await openMenu(page);
    // The menu listens for Escape a moment after it shows: keep pressing, as a player would.
    await expect(async () => {
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden({ timeout: 500 });
    }).toPass({ timeout: 5000 });
    await expect(wordStart(page)).toBeFocused();
  });

  test('Signaler opens the report', async ({ page }) => {
    const menu = await openMenu(page);
    await menu.getByRole('button', { name: /^Signaler/ }).click();
    await expect(menu).toBeHidden();
    await expect(reportSheet(page)).toBeVisible();
  });
});

test.describe('on a computer, beside the grid', () => {
  test.skip(({ isMobile }) => isMobile, 'a phone has the menu instead');

  test('Aide opens, and Back returns to the grid', async ({ page }) => {
    await openGrid(page);
    await page.getByRole('main').getByRole('link', { name: 'Aide' }).click();
    await expect(page).toHaveURL(/\/aide$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/play$/);
    await expect(wordStart(page)).toBeVisible();
  });

  test('Signaler opens the report', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    await page.getByRole('button', { name: 'Signaler', exact: true }).click();
    await expect(reportSheet(page)).toBeVisible();
  });
});
