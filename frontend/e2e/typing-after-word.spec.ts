import { expect, test, type Page } from '@playwright/test';

import { answerWith, signedIn } from './lib/api';
import { ANSWERS, letterAt, settled, tapCell } from './lib/play';

type Cell = readonly [row: number, column: number];

// « Note de musique », then the two words that follow it; the last one starts on a letter of the one before.
const NOTE: ReadonlyArray<Cell> = [[9, 12], [10, 12], [11, 12], [12, 12]];
const CHANGED: ReadonlyArray<Cell> = [2, 3, 4, 5, 6, 7, 8, 9].map((column) => [10, column]);
const INSIDE: ReadonlyArray<Cell> = [[11, 2], [12, 2]];
const WORDS = [NOTE, CHANGED, INSIDE];

const answer = ([row, column]: Cell) => ANSWERS.find((a) => a.row === row - 1 && a.col === column - 1)!.letter;

async function openGridThatConfirmsWords(page: Page): Promise<void> {
  await answerWith(page, signedIn({ capabilities: ['hint', 'grilles:generate'] }));
  await page.goto('/sur-mesure');
  await settled(page);
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.waitForURL(/\/play\?grille=/);
  await expect(letterAt(page, ...NOTE[0]!)).toBeVisible();
  await settled(page);
}

test('letters typed right after a confirmed word all land in the next words', async ({ page }) => {
  await openGridThatConfirmsWords(page);
  await tapCell(letterAt(page, ...NOTE[0]!));

  for (const word of WORDS) {
    for (const cell of word) await page.keyboard.press(answer(cell));
    // The verdict comes from the server; the celebration that follows it must not hold the typing.
    await expect(letterAt(page, ...word.at(-1)!)).toHaveAttribute('aria-readonly', 'true');
  }
  for (const cell of WORDS.flat()) await expect(letterAt(page, ...cell), cell.join()).toHaveValue(answer(cell));
});
