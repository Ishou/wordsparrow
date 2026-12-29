/**
 * Multiplayer word auto-validation contract.
 *
 * The server is authoritative: when the player fills the last letter
 * of a word and every cell is correct, the server broadcasts a
 * `wordLocked` frame whose `positions` mark the cells locked. From
 * that point on, the server silently ignores subsequent `cellUpdate`
 * frames targeting any of those positions. The route reduces the
 * frame into `validatedPositions`, which `<Grid>` renders sage +
 * read-only via the existing `letterCellValidated` style.
 *
 * The MSW WebSocket mock encodes the same contract for previews:
 * `lobbyStore.ts` exports `MOCK_ANSWERS` carrying "DEMO" across
 * (0,1)..(0,4) (matches `buildMockPuzzle`'s single across clue), and
 * `game.ts` emits `wordLocked` once those four cells hold the right
 * letters. Locked positions are tracked in the WS handler too — a
 * write to a locked cell never produces a `cellUpdated` echo.
 */
import { expect, test, type Locator, type Page } from '@playwright/test';

import { startMultiplayerGame } from './lib/multiHelpers';
import { tapCell } from './lib/play';

function letterInput(page: Page, row: number, col: number): Locator {
  return page.locator(
    `input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`,
  );
}

async function typeWordAcross(
  page: Page,
  row: number,
  startCol: number,
  letters: readonly string[],
): Promise<void> {
  await tapCell(letterInput(page, row, startCol));
  for (const letter of letters) await page.keyboard.press(letter);
}

test('completing a correct word broadcasts wordLocked and locks the cells for the local client', async ({ page }) => {
  await startMultiplayerGame(page);

  // Type "DEMO" across (0,1)..(0,4) — matches `MOCK_ANSWERS` in
  // `lobbyStore.ts`. The mock echoes a `cellUpdated` per keystroke
  // and emits a single `wordLocked` once the 4th letter is correct.
  await typeWordAcross(page, 0, 1, ['D', 'E', 'M', 'O']);

  // A phone's inputs are always `readonly` to keep its keyboard away; only this one says locked.
  for (let col = 1; col <= 4; col++) {
    const cell = letterInput(page, 0, col);
    await expect(cell).toHaveAttribute('aria-readonly', 'true');
  }
});

test('typing a wrong last letter does not lock anything', async ({ page }) => {
  await startMultiplayerGame(page);

  // D, E, M, X — last letter wrong, so the mock's word check finds
  // (0,4)='X' != 'O' and emits no wordLocked.
  await typeWordAcross(page, 0, 1, ['D', 'E', 'M', 'X']);
  await page.waitForTimeout(500);

  for (let col = 1; col <= 4; col++) {
    const cell = letterInput(page, 0, col);
    await expect(cell).not.toHaveAttribute('aria-readonly', 'true');
  }
});

test('writes to a locked cell are silently ignored by the server', async ({ page }) => {
  await startMultiplayerGame(page);
  await typeWordAcross(page, 0, 1, ['D', 'E', 'M', 'O']);

  const first = letterInput(page, 0, 1);
  await expect(first).toHaveAttribute('aria-readonly', 'true');

  await tapCell(first);
  await page.keyboard.press('Z');
  await expect(first).toHaveValue('D');
});

test('player score reflects locked-cell count', async ({ page }) => {
  await startMultiplayerGame(page);

  // Mock puzzle is 5×5 with one block at (2,2) and one definition at
  // (0,0): 25 − 1 − 1 = 23 letter cells. The score starts empty.
  await expect(page.locator('input[data-cell-kind="letter"]')).toHaveCount(23);
  const me = page.getByRole('list', { name: 'Joueurs' }).getByRole('listitem').filter({ hasText: 'Toi' });
  await expect(me).toHaveCount(1);
  await expect(me.getByRole('img', { name: / : 0 lettre validée$/ })).toBeVisible();

  // Lock the "DEMO" word — 4 cells move into `lockedPositions`, credited
  // to the local player's account (ADR-0102 score, ADR-0066 (e) identity).
  await typeWordAcross(page, 0, 1, ['D', 'E', 'M', 'O']);
  await expect(me.getByRole('img', { name: / : 4 lettres validées$/ })).toBeVisible();
});
