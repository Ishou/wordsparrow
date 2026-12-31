import { expect, test, type Page } from '@playwright/test';

import { answerNow, answerWith, GUEST, signedIn } from './lib/api';
import { ANSWERS, fillCells, settled, tapCell } from './lib/play';
import { fr } from '../src/ui/i18n/messages.fr';

// Solo grid verification (ADR-0099): Vérifier checks filled, not-yet-locked cells — correct ones lock, wrong ones stay editable.

const WIN_HEADING = fr['play.win.headline'];

// Vertically-isolated across word (row 11, cols 8–14): its start cell has no down clue, so one click selects 'across'.
const WORD = ANSWERS.filter((a) => a.row === 11 && a.col >= 8).slice().sort((x, y) => x.col - y.col);

async function gotoPlay(page: Page): Promise<void> {
  await page.addInitScript(() => window.localStorage.clear());
  await page.setViewportSize({ width: 420, height: 880 });
  await page.goto('/play');
  await page.waitForSelector('input[data-cell-kind="letter"]', { state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(120);
}

const verifyButton = (page: Page) => page.getByRole('button', { name: 'Vérifier' });
const slot = (page: Page, { row, col }: { readonly row: number; readonly col: number }) => page.locator(`input[data-row="${row}"][data-col="${col}"]`);

test('Vérifier keeps the right letters, leaves the wrong one editable, and rests for a while', async ({ page }) => {
  await answerWith(page, signedIn());
  await gotoPlay(page);
  const last = WORD.at(-1)!;
  await fillCells(page, [...WORD.slice(0, -1), { ...last, letter: last.letter === 'Z' ? 'Q' : 'Z' }]);

  await expect(verifyButton(page)).toBeEnabled();
  await verifyButton(page).click();

  for (const cell of WORD.slice(0, -1)) {
    await expect(slot(page, cell)).toHaveAttribute('aria-readonly', 'true');
    await expect(slot(page, cell)).toHaveValue(cell.letter);
  }
  await expect(page.locator('input[aria-readonly="true"]')).toHaveCount(WORD.length - 1);
  await expect(slot(page, last)).not.toHaveAttribute('aria-readonly', 'true');
  await expect(slot(page, last)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/^\d+ justes, 1 à revoir$/)).toBeVisible();
  // Right or wrong, a check starts the 30 minutes of rest, counted in place of the button.
  await expect(verifyButton(page)).toHaveCount(0);
  await expect(page.getByText(/^Vérifier Dans\s\d+\smin$/)).toBeVisible();

  await tapCell(slot(page, last));
  await page.keyboard.press(last.letter);
  await expect(slot(page, last)).not.toHaveAttribute('aria-invalid', 'true');
});

test('checking a fully right grid wins it', async ({ page }) => {
  await answerWith(page, signedIn());
  await gotoPlay(page);
  await fillCells(page, ANSWERS);
  await expect(verifyButton(page)).toBeEnabled();
  await verifyButton(page).click();
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeVisible();
});

test('a guest signs in from Vérifier and finds the same grid again, letters kept', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.setViewportSize({ width: 420, height: 880 });
  // Only the grid of the day asks for an account (ADR-0135).
  const grid = `/play?date=${new Date().toISOString().slice(0, 10)}`;
  await page.goto(grid);
  await settled(page);
  await tapCell(slot(page, WORD[0]!));
  for (const { letter } of WORD) await page.keyboard.press(letter);
  await expect(verifyButton(page)).toBeEnabled();

  await verifyButton(page).focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByRole('dialog', { name: 'Connecte-toi pour vérifier ta grille' });
  await expect(sheet).toHaveAccessibleDescription(/avec tes lettres/);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  await expect(verifyButton(page)).toBeFocused();

  await page.keyboard.press('Enter');
  await expect(sheet.getByRole('link', { name: 'Recevoir un code par e-mail' })).toHaveAttribute('href', `/connexion?returnTo=${encodeURIComponent(grid)}`);
  const google = await sheet.getByRole('link', { name: 'Continuer avec Google' }).getAttribute('href');
  const returnTo = new URL(google!).searchParams.get('return_to')!;
  expect(returnTo).toBe(page.url());

  const back = await page.context().newPage();
  await answerWith(back, signedIn());
  await back.goto(returnTo);
  for (const cell of WORD) await expect(slot(back, cell)).toHaveValue(cell.letter);
  await verifyButton(back).click();
  await expect(back.locator('input[aria-readonly="true"]')).toHaveCount(WORD.length);
});

test('a session that ends is told on « Vérifier », and the player signs in again from there, letters kept', async ({ page }) => {
  await answerWith(page, signedIn());
  await gotoPlay(page);
  await fillCells(page, WORD);
  await expect(verifyButton(page)).toBeEnabled();
  await answerNow(page, [...GUEST, { method: 'post', path: '/v1/puzzles/:puzzleId/verify', status: 401, body: { type: 'about:blank', title: 'unauthenticated', status: 401 } }]);
  await verifyButton(page).click();

  const sheet = page.getByRole('dialog', { name: 'Tu n’es plus connecté' });
  await expect(sheet).toHaveAccessibleDescription(/avec tes lettres/);
  await expect(sheet.getByRole('link', { name: 'Continuer avec Google' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();
  for (const cell of WORD) await expect(slot(page, cell)).toHaveValue(cell.letter);
  // From now on the page knows them for a guest.
  await verifyButton(page).click();
  await expect(page.getByRole('dialog', { name: 'Connecte-toi pour vérifier ta grille' })).toBeVisible();
});
