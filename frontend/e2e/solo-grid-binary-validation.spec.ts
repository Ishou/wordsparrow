import { expect, test, type Page } from '@playwright/test';

import { ANSWERS, fillCells, still } from './lib/play';
import { fr } from '../src/ui/i18n/messages.fr';

// Solo validation (ADR-0076 §§7–9): no per-word verdict — one whole-grid binary check, only once every cell is filled.

const NOT_SOLVED = 'Il reste des erreurs';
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

async function clickCell(page: Page, row: number, col: number): Promise<void> {
  await page.locator(`div[data-row="${row}"][data-col="${col}"]`).click();
  await still(page);
}

function tapKey(page: Page, letter: string): Promise<void> {
  return page.getByRole('button', { name: letter, exact: true }).click();
}

async function typeWord(page: Page, letters: readonly string[]): Promise<void> {
  for (const ch of letters) await tapKey(page, ch);
}

const lockedCount = (page: Page) => page.locator('input[aria-readonly="true"]').count();

test('typing a full word in solo never validates or locks it', async ({ page }) => {
  await gotoPlay(page);
  await clickCell(page, WORD[0].row, WORD[0].col);
  await typeWord(page, WORD.map((c) => c.letter));

  // No per-word verdict: nothing locks, no pulse, no pill, no win.
  await page.waitForTimeout(250);
  expect(await lockedCount(page)).toBe(0);
  await expect(page.locator('[data-validating="true"]')).toHaveCount(0);
  await expect(page.getByText(NOT_SOLVED)).toBeHidden();
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeHidden();
});

test('the whole-grid check fires only on completion and a solved verdict wins', async ({ page }) => {
  await gotoPlay(page);
  const rest = ANSWERS.filter((a) => !(a.row === 11 && a.col >= 8));
  await fillCells(page, rest);

  await clickCell(page, WORD[0].row, WORD[0].col);
  // Type all but the last letter: the grid is still one cell short, so no verdict yet.
  await typeWord(page, WORD.slice(0, -1).map((c) => c.letter));
  await page.waitForTimeout(250);
  expect(await lockedCount(page)).toBe(0);
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeHidden();

  // The final letter completes the grid → the one binary check runs → solved.
  await tapKey(page, WORD[WORD.length - 1].letter);
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeVisible();
  await expect(page.locator(`input[data-row="${WORD[0].row}"][data-col="${WORD[0].col}"]`))
    .toHaveAttribute('aria-readonly', 'true');
});

test('a wrong full grid shows the not-yet pill, marks no cell, and re-checks on edit', async ({ page }) => {
  await gotoPlay(page);
  const rest = ANSWERS.filter((a) => !(a.row === 11 && a.col >= 8));
  await fillCells(page, rest);

  await clickCell(page, WORD[0].row, WORD[0].col);
  const wrong = WORD.map((c) => c.letter);
  wrong[wrong.length - 1] = wrong[wrong.length - 1] === 'X' ? 'W' : 'X';
  await typeWord(page, wrong);

  // Binary negative verdict: a transient status pill, no cell-specific marking.
  await expect(page.getByText(NOT_SOLVED)).toBeVisible();
  expect(await lockedCount(page)).toBe(0);
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeHidden();

  // Fixing the wrong cell re-runs the whole-grid check → solved.
  await tapKey(page, WORD[WORD.length - 1].letter);
  await expect(page.getByRole('heading', { name: WIN_HEADING })).toBeVisible();
});

for (const [name, width, height] of [['small phone', 360, 640], ['phone', 390, 844], ['desktop', 1280, 800]] as const) {
  test(`the not-yet message neither moves nor covers the grid on a ${name}`, async ({ page }) => {
    await gotoPlay(page);
    await page.setViewportSize({ width, height });
    const last = ANSWERS[ANSWERS.length - 1];
    await fillCells(page, ANSWERS.slice(0, -1));
    await clickCell(page, last.row, last.col);
    const cell = page.locator(`div[data-row="${last.row}"][data-col="${last.col}"]`);
    const viewport = page.locator('div:has(> div[style*="scale("])');
    const before = { cell: await cell.boundingBox(), viewport: await viewport.boundingBox() };

    await page.keyboard.press(last.letter === 'X' ? 'w' : 'x');
    const message = page.getByText(NOT_SOLVED);
    await expect(message).toBeVisible();
    const shown = (await message.boundingBox())!;
    const grid = (await page.getByRole('group', { name: 'Grille' }).boundingBox())!;
    const bottom = Math.min(grid.y + grid.height, before.viewport!.y + before.viewport!.height);
    expect(shown.y >= Math.floor(bottom) || shown.x >= Math.floor(grid.x + grid.width) || shown.y + shown.height <= Math.max(grid.y, before.viewport!.y), 'above the grid, under it or beside it').toBe(true);
    expect({ cell: await cell.boundingBox(), viewport: await viewport.boundingBox() }).toEqual(before);

    await page.keyboard.press('Backspace');
    await expect(message).toBeHidden();
    expect({ cell: await cell.boundingBox(), viewport: await viewport.boundingBox() }).toEqual(before);
  });
}
