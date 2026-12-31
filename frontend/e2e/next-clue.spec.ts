// « Suivante » takes the colour of an action while the word in hand is full, and leads to a word with an empty cell.
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight, choose, looks } from './lib/display';
import { ANSWERS, boxOf, clueCard, gridView, inHand, letterAt, openGrid, PHONE, still, tapCell, wordStart } from './lib/play';

const NEXT = 'button[aria-label^="Définition suivante"]';
const next = (page: Page) => page.locator(NEXT);
const lit = (page: Page) => page.getByRole('button', { name: 'Définition suivante à remplir', exact: true });

/** « Adverbe de lieu », in hand, written to its end. */
async function fillWord(page: Page): Promise<void> {
  const cells = await clueCard(page).locator('button[tabindex="-1"]').count();
  const { row, col } = await wordStart(page).evaluate((input) => ({ row: Number(input.dataset.row), col: Number(input.dataset.col) }));
  const across = (await clueCard(page).textContent())!.includes('horizontal');
  for (let i = 0; i < cells; i += 1) {
    const { letter } = ANSWERS.find((a) => a.row === row + (across ? 0 : i) && a.col === col + (across ? i : 0))!;
    await page.keyboard.press(letter);
  }
}

for (const [device, use] of [['a phone', PHONE], ['a computer', { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false }]] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);

    test('it lights on a full word without moving, leads on, and goes out with a letter erased', async ({ page }) => {
      await openGrid(page);
      await tapCell(wordStart(page));
      const [quiet, place] = [await looks(page, NEXT), await boxOf(next(page))];
      await fillWord(page);
      await expect(lit(page)).toBeVisible();
      expect((await looks(page, NEXT)).ground).not.toBe(quiet.ground);
      expect(await boxOf(next(page))).toEqual(place);
      await runAxe(page, `« Suivante » lit, ${device}`);

      await page.keyboard.press('Backspace');
      await expect(lit(page)).toHaveCount(0);
      expect((await looks(page, NEXT)).ground).toBe(quiet.ground);

      // Erasing also goes one cell back.
      await page.keyboard.type('aa');
      await expect(lit(page)).toBeVisible();
      const word = await clueCard(page).locator('p').first().textContent();
      await lit(page).click();
      await expect(clueCard(page).locator('p').first()).not.toHaveText(word!);
      await expect(inHand(page)).toHaveValue('');
      await expect(lit(page)).toHaveCount(0);
    });

    test('a letter that fills the last hole of a word moves neither the cursor nor the view, here and in the panel', async ({ page }) => {
      await openGrid(page);
      await tapCell(wordStart(page));
      await fillWord(page);
      const hole = letterAt(page, 12, 12);
      const letter = await hole.inputValue();
      await tapCell(hole);
      if (!(await clueCard(page).textContent())!.includes('Adverbe de lieu')) await tapCell(hole);
      await page.keyboard.press('Delete');
      await expect(hole).toHaveValue('');
      await still(page);
      const view = () => gridView(page).evaluate((el) => (el.firstElementChild as HTMLElement).style.transform);
      const place = await view();
      for (const typed of [letter, 'Z', letter]) {
        await page.keyboard.press(typed);
        await expect(hole).toHaveValue(typed);
        await expect(hole).toBeFocused();
        await expect(clueCard(page).locator('button[data-current]')).toHaveText(typed);
        // Longer than a glide of the view.
        await page.waitForTimeout(600);
        expect(await view()).toBe(place);
      }
      await expect(lit(page)).toBeVisible();
    });
  });
}

test.describe('its colour', () => {
  test.use(PHONE);
  for (const night of [false, true]) {
    for (const strong of [false, true]) {
      test(`reads ${night ? 'at night' : 'by day'}${strong ? ', with a stronger contrast' : ''}`, async ({ page }) => {
        if (night) await atNight(page);
        if (strong) await choose(page, 'strongContrast');
        await openGrid(page);
        await tapCell(wordStart(page));
        await fillWord(page);
        await expect(lit(page)).toBeVisible();
        expect((await looks(page, NEXT)).textOnGround).toBeGreaterThan(strong ? 7 : 4.5);
      });
    }
  }

  test('is the one of the player with forced colours', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openGrid(page);
    await tapCell(wordStart(page));
    const quiet = await looks(page, NEXT);
    await fillWord(page);
    await expect(lit(page)).toBeVisible();
    const colours = await looks(page, NEXT);
    expect(colours.ground).not.toBe(quiet.ground);
    expect(colours.textOnGround).toBeGreaterThan(4.5);
  });
});
