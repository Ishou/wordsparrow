import { expect, test } from '@playwright/test';

import { boxOf, clueCard, key, letterAt, openGrid, PHONE, tapCell, wordStart } from './lib/play';

test.describe('on a phone', () => {
  test.use(PHONE);

  test('opening the grid waits for a tap, with no cell in hand', async ({ page }) => {
    await openGrid(page);
    await expect(page.locator('input:focus')).toHaveCount(0);
  });

  test('tapping a cell then the keys writes a word, and the last letter can be erased', async ({ page }) => {
    await openGrid(page);
    const first = wordStart(page);
    await tapCell(first);
    await expect(first).toBeFocused();
    await key(page, 'B').click();
    await expect(first).toHaveValue('B');
    await expect(first).not.toBeFocused();
    const second = page.locator('input:focus');
    const name = await second.getAttribute('aria-label');
    await key(page, 'O').click();
    await expect(page.getByLabel(name!, { exact: true })).toHaveValue('O');

    await key(page, 'Effacer').click();
    await expect(page.getByLabel(name!, { exact: true })).toHaveValue('');
    await expect(first).toHaveValue('B');
  });

  test('every key is big enough for a thumb', async ({ page }) => {
    await openGrid(page);
    for (const label of [...'AZERTYUIOPQSDFGHJKLMWXCVBN', 'Effacer', 'Voir la grille de près']) {
      const { width, height } = await boxOf(key(page, label));
      expect(height, label).toBeGreaterThanOrEqual(44);
      expect(width, label).toBeGreaterThanOrEqual(24);
    }
  });

  test('the clue card shows the word being written and leads to its cells', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    await key(page, 'B').click();
    const tiles = clueCard(page).locator('[aria-hidden="true"] button');
    await expect(tiles.first()).toHaveText('B');
    await tiles.nth(3).click();
    await expect(letterAt(page, 12, 12)).toBeFocused();
    await expect(clueCard(page)).toContainText('horizontal');
  });

  test('« Définition précédente » moves to another clue', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    const before = await clueCard(page).textContent();
    await clueCard(page).getByRole('button', { name: 'Définition précédente' }).click();
    await expect(clueCard(page)).not.toHaveText(before!);
  });
});

test.describe('on a computer', () => {
  test.use({ viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });

  test('the grid opens ready to type, without on-screen keys', async ({ page }) => {
    await openGrid(page);
    const cell = page.locator('input:focus');
    await expect(cell).toHaveCount(1);
    const name = await cell.getAttribute('aria-label');
    await page.keyboard.press('b');
    await expect(page.getByLabel(name!, { exact: true })).toHaveValue('B');
    await expect(key(page, 'B')).toHaveCount(0);
  });

  test('a letter of the clue card leads to its cell, along the word', async ({ page }) => {
    await openGrid(page);
    await tapCell(wordStart(page));
    await clueCard(page).getByRole('button', { includeHidden: true }).nth(3).click();
    await expect(letterAt(page, 12, 12)).toBeFocused();
    await page.keyboard.press('b');
    await expect(letterAt(page, 12, 12)).toHaveValue('B');
    await expect(letterAt(page, 12, 13)).toBeFocused();
    await expect(clueCard(page)).toContainText('Adverbe de lieu');
  });
});
