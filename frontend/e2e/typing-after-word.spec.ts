import { expect, test, type Page } from '@playwright/test';

import { answerWith, signedIn, type Answer } from './lib/api';
import { hearSocket, startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, clueCard, gridView, key, letterAt, letters, PHONE, settled, still, tapCell } from './lib/play';

type Cell = readonly [row: number, column: number];

// « Note de musique », then the word that follows it.
const NOTE: ReadonlyArray<Cell> = [[9, 12], [10, 12], [11, 12], [12, 12]];
const LAST = NOTE.at(-1)!;
const NEXT: Cell = [10, 2];

const answer = ([row, column]: Cell) => ANSWERS.find((a) => a.row === row - 1 && a.col === column - 1)!.letter;
const word = NOTE.map(answer);
const written = (page: Page) => letters(page).evaluateAll((cells) => cells.map((c) => (c as HTMLInputElement).value).join(''));
const view = (page: Page) => gridView(page).evaluate((el) => (el.firstElementChild as HTMLElement).style.transform);

async function openGridThatConfirmsWords(page: Page, lateMs = 0): Promise<void> {
  const late: Answer = { method: 'post', path: '/v1/puzzles/:puzzleId/check-word', lateMs };
  await answerWith(page, [...signedIn({ capabilities: ['hint', 'grilles:generate'] }), late]);
  await page.goto('/sur-mesure');
  await settled(page);
  await page.getByRole('button', { name: 'Commencer' }).click();
  await page.waitForURL(/\/play\?grille=/);
  await expect(letterAt(page, ...NOTE[0]!)).toBeVisible();
  await settled(page);
  await tapCell(letterAt(page, ...NOTE[0]!));
  // Two words start there; a second press turns to the other one.
  if (!(await clueCard(page).textContent())?.includes('Note de musique')) await tapCell(letterAt(page, ...NOTE[0]!));
  await expect(clueCard(page)).toContainText('Note de musique');
}

/** How much of the line a little inside the foot of a cell is not of the colour of its face, as painted; the grid may be drawn smaller than its size. */
async function dotted(page: Page, cell: Cell): Promise<number> {
  const { x, y, width, height } = (await letterAt(page, ...cell).locator('..').boundingBox())!;
  const image = (await page.screenshot({ scale: 'css', clip: { x, y, width, height } })).toString('base64');
  return page.evaluate(async (png) => {
    const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${png}`)).blob());
    const canvas = new OffscreenCanvas(drawn.width, drawn.height).getContext('2d')!;
    canvas.drawImage(drawn, 0, 0);
    const [left, across] = [12, drawn.width - 24];
    const rows = [6, 7, 8, 9].map((up) => canvas.getImageData(left, drawn.height - up, across, 1).data);
    const [r, g, b] = canvas.getImageData(left, drawn.height - 13, 1, 1).data;
    return Math.max(...rows.map((data) => {
      let apart = 0;
      for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i]! - r!) + Math.abs(data[i + 1]! - g!) + Math.abs(data[i + 2]! - b!) > 150) apart += 1;
      return apart / across;
    }));
  }, image);
}

const PEER = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c';
const DEMO = [...'DEMO'].map((letter, i) => ({ letter, row: 0, column: i + 1 }));
const demoAt = (page: Page, column: number) => letterAt(page, 1, column + 1);

const devicesPlayed = [
  { device: 'a phone', use: PHONE, type: async (page: Page, keys: ReadonlyArray<string>) => { for (const k of keys) await key(page, k).tap(); }, next: (page: Page) => page.getByRole('button', { name: /^Définition suivante/ }).tap(), erase: 'Effacer' },
  { device: 'a computer', use: { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }, type: async (page: Page, keys: ReadonlyArray<string>) => { for (const k of keys) await page.keyboard.press(k); }, next: (page: Page) => page.keyboard.press('Tab'), erase: 'Backspace' },
] as const;

for (const { device, use, type, next, erase } of devicesPlayed) {
  test.describe(`on ${device}`, () => {
    test.use(use);

    test('a word found in a grid that confirms them keeps the cursor and the view until the player goes on', async ({ page }) => {
      await openGridThatConfirmsWords(page);
      const clue = await clueCard(page).locator('p').first().textContent();
      await type(page, word);
      await expect(letterAt(page, ...LAST)).toHaveAttribute('aria-readonly', 'true');
      await still(page);
      const [before, place] = [await written(page), await view(page)];

      await type(page, ['Z', 'E', erase, erase]);
      // Longer than the animation of a found word, and than any delay the cursor once had.
      await page.waitForTimeout(2500);
      expect(await written(page)).toBe(before);
      expect(await view(page)).toBe(place);
      await expect(letterAt(page, ...LAST)).toBeFocused();
      await expect(clueCard(page).locator('p').first()).toHaveText(clue!);

      await next(page);
      await expect(letterAt(page, ...NEXT)).toBeFocused();
      await type(page, [answer(NEXT)]);
      await expect(letterAt(page, ...NEXT)).toHaveValue(answer(NEXT));
    });

    test('a full word wears dots while the server checks it, the cell in hand too', async ({ page }) => {
      await openGridThatConfirmsWords(page, 3000);
      await type(page, word.slice(0, -1));
      expect(await dotted(page, NOTE[1]!)).toBeLessThan(0.1);
      await type(page, word.slice(-1));
      await expect(page.locator('[data-validating]')).toHaveCount(NOTE.length);
      await still(page);
      for (const cell of [NOTE[1]!, LAST]) expect(await dotted(page, cell)).toBeGreaterThan(0.25);
      await expect(letterAt(page, ...LAST)).toHaveAttribute('aria-readonly', 'true');
      await expect(page.locator('[data-validating]')).toHaveCount(0);
    });

    test('a letter too many, typed while the server checks a right word, does not spoil it', async ({ page }) => {
      await openGridThatConfirmsWords(page, 800);
      await type(page, [...word, word.at(-1) === 'Z' ? 'Q' : 'Z']);
      await expect(letterAt(page, ...LAST)).toHaveValue(word.at(-1) === 'Z' ? 'Q' : 'Z');
      for (const cell of NOTE) {
        await expect(letterAt(page, ...cell)).toHaveAttribute('aria-readonly', 'true');
        await expect(letterAt(page, ...cell)).toHaveValue(answer(cell));
      }
    });

    test('a wrong word is corrected by typing over its last letter', async ({ page }) => {
      await openGridThatConfirmsWords(page);
      await type(page, [...word.slice(0, -1), word.at(-1) === 'Z' ? 'Q' : 'Z']);
      await expect(page.getByText('Pas encore ce mot-là')).toBeVisible();
      await type(page, word.slice(-1));
      await expect(letterAt(page, ...LAST)).toHaveAttribute('aria-readonly', 'true');
    });

    test('in a shared game, a word found by the player keeps the cursor', async ({ page }) => {
      await startMultiplayerGame(page);
      await tapCell(demoAt(page, 1));
      await type(page, [...'DEMO']);
      await expect(demoAt(page, 4)).toHaveAttribute('aria-readonly', 'true');
      await type(page, ['Z', erase]);
      await page.waitForTimeout(1000);
      await expect(demoAt(page, 4)).toBeFocused();
      expect(await written(page)).toBe('DEMO');
    });

    test('in a shared game, a word found by another player under the cursor keeps it there and is said whole', async ({ page }) => {
      await hearSocket(page);
      await startMultiplayerGame(page);
      await tapCell(demoAt(page, 1));
      await type(page, ['D']);
      await expect(demoAt(page, 2)).toBeFocused();
      const place = await view(page);
      await page.evaluate(({ cells, peer }) => {
        const { __socket__ } = window as unknown as { __socket__: WebSocket };
        const say = (frame: object) => __socket__.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(frame) }));
        const at = '2026-06-27T15:31:00Z';
        say({ type: 'playerJoined', playerId: peer, sessionId: peer, pseudonym: 'Camille', joinedAt: at });
        // The first letter belongs to a word found before.
        say({ type: 'wordLocked', positions: [{ row: 0, column: 1 }], lockedBy: peer, lockedAt: at });
        for (const cell of cells) say({ type: 'cellUpdated', sessionId: peer, writtenAt: at, ...cell });
        say({ type: 'wordLocked', positions: cells.map(({ row, column }) => ({ row, column })), lockedBy: peer, lockedAt: at });
      }, { cells: DEMO.slice(1), peer: PEER });
      await expect(demoAt(page, 4)).toHaveAttribute('aria-readonly', 'true');
      await expect(page.locator('[aria-live="polite"]').filter({ hasText: /^Camille a trouvé DEMO$/ })).toBeAttached();
      await expect(demoAt(page, 2)).toBeFocused();
      expect(await view(page)).toBe(place);
      expect(await written(page)).toBe('DEMO');
    });
  });
}
