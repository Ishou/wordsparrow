import { expect, test, type Page } from '@playwright/test';

import { boxOf, clueCard, key, letterAt, letters, openGrid, PHONE, tapCell, wordStart } from './lib/play';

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

  test.describe('before any cell is in hand', () => {
    test.use({ viewport: { width: 390, height: 664 } });

    /** Taps the keys and reads the letters back in the tiles of the clue card, whose clue must not change. */
    async function writeOnTheClue(page: Page): Promise<void> {
      const clue = clueCard(page).locator('p').first();
      const text = await clue.textContent();
      const before = await letters(page).evaluateAll((cells) => cells.filter((c) => (c as HTMLInputElement).value).length);
      for (const letter of 'ABC') await key(page, letter).tap();
      await expect(clueCard(page).locator('[aria-hidden="true"] button').filter({ hasText: /./ })).toHaveText(['A', 'B', 'C']);
      await expect(clue).toHaveText(text!);
      expect(await letters(page).evaluateAll((cells) => cells.filter((c) => (c as HTMLInputElement).value).length)).toBe(before + 3);
      // Read-only, so that the phone's own keyboard stays away.
      await expect(page.locator('input:focus')).toHaveAttribute('readonly');
    }

    test('the keys write the clue on show', async ({ page }) => {
      await openGrid(page);
      await key(page, 'Effacer').tap();
      await expect(page.locator('input:focus')).toHaveCount(0);
      await writeOnTheClue(page);
    });

    for (const [arrow, presses] of [['Définition suivante', 1], ['Définition suivante', 2], ['Définition précédente', 1]] as const) {
      test(`« ${arrow} » × ${presses}, then the keys write that clue`, async ({ page }) => {
        await openGrid(page);
        for (let i = 0; i < presses; i++) await clueCard(page).getByRole('button', { name: arrow }).tap();
        await writeOnTheClue(page);
      });
    }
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
