// In and out of the grid with the keys of a computer, or of a keyboard plugged into a phone.
import { expect, test, type Page } from '@playwright/test';

import { fr } from '../src/ui/i18n/messages.fr';
import { answerWith, GUEST, signedIn } from './lib/api';
import { EXAMPLE, openAs } from './lib/authored';
import { hearSocket, startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, GRID_ID, gridView, inHand, key, letters, openGrid, PHONE, settled } from './lib/play';

const back = (page: Page) => page.getByRole('button', { name: 'Retour', exact: true });
const place = (page: Page) => inHand(page).evaluate((el: HTMLElement) => `${el.dataset.row},${el.dataset.col}`);
/** Where the grid stands and how far anything around it has scrolled. */
const view = (page: Page) => gridView(page).evaluate((el) => {
  const around: number[] = [];
  for (let up: Element | null = el; up; up = up.parentElement) around.push(up.scrollLeft, up.scrollTop);
  return [(el.firstElementChild as HTMLElement).style.transform, ...around];
});

const GRIDS: ReadonlyArray<readonly [string, (page: Page) => Promise<void>]> = [
  ['the grid of the day', openGrid],
  ['a shared game', (page) => startMultiplayerGame(page)],
  ['a custom grid', async (page) => {
    await openAs(page, signedIn({ capabilities: ['hint', 'grilles:generate'] }), '/sur-mesure');
    await settled(page);
    await page.getByRole('button', { name: 'Commencer' }).click();
  }],
  ['a received grid', async (page) => {
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await page.getByRole('button', { name: 'Jouer' }).click();
  }],
];

for (const [screen, use] of [['computer', {}], ['phone', PHONE]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    for (const [name, open] of GRIDS) {
      test(`Escape leaves ${name}, and comes back to the same letter`, async ({ page }) => {
        await open(page);
        await expect(inHand(page)).toBeVisible();
        await settled(page);
        await page.keyboard.press('Tab');
        await settled(page);
        const [letter, seen] = [await place(page), await view(page)];

        await page.keyboard.press('Escape');
        await expect(back(page)).toBeFocused();
        for (const pressed of ['a', 'ArrowRight', 'ArrowDown']) await page.keyboard.press(pressed);
        await expect(back(page)).toBeFocused();
        await page.keyboard.press('Escape');
        expect(await place(page)).toBe(letter);
        await expect(inHand(page)).toHaveValue('');

        await page.keyboard.press('Escape');
        const controls: string[] = [];
        for (let i = 0; i < 50 && (await inHand(page).count()) === 0; i++) {
          controls.push(await page.evaluate(() => document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent!));
          await page.keyboard.press('Tab');
        }
        expect(controls).toEqual(expect.arrayContaining(['Retour', 'Définition suivante']));
        expect(await place(page)).toBe(letter);
        expect(await view(page)).toEqual(seen);
        expect(await page.locator('[data-cell-kind][tabindex="0"]').count()).toBe(1);
      });
    }

    test('a shared game without a host can be taken over with the keyboard', async ({ page }) => {
      await hearSocket(page);
      await startMultiplayerGame(page);
      await page.evaluate(() => (window as unknown as { __socket__: WebSocket }).__socket__.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'ownershipChanged', newOwnerUserId: null, at: '2026-06-27T15:31:00Z' }) })));
      const takeOver = page.getByRole('button', { name: 'Reprendre la partie' });
      await expect(takeOver).toBeVisible();
      await settled(page);
      expect(await takeOver.evaluate((el) => { const { left, top, width, height } = el.getBoundingClientRect(); return document.elementFromPoint(left + width / 2, top + height / 2) === el; })).toBe(true);
      await inHand(page).focus();
      await page.keyboard.press('Escape');
      for (let i = 0; i < 20 && !(await takeOver.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
      await expect(takeOver).toBeFocused();
    });

    test('Escape then Enter leaves the page', async ({ page }) => {
      await openGrid(page);
      await page.keyboard.press('Escape');
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/$/);
    });

    test('a finished grid is one stop, and lets go of the keyboard', async ({ page }) => {
      await openGrid(page);
      await page.evaluate(({ id, all }) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${id}`, JSON.stringify({ e: all.flatMap(({ row, col, letter }) => [row, col, letter]), k: all.flatMap(({ row, col }) => [row, col]), s: 60 })), { id: GRID_ID, all: ANSWERS });
      await page.reload();
      await page.getByRole('button', { name: fr['play.win.look'] }).click();
      await expect(letters(page).first()).toBeVisible();
      await settled(page);
      await expect(inHand(page)).toHaveCount(0);
      await page.keyboard.press('Escape');
      await expect(inHand(page)).toHaveAttribute('aria-readonly', 'true');
      await page.keyboard.press('Escape');
      await expect(back(page)).toBeFocused();
    });

    test('a grid still loading has nowhere to come back to', async ({ page }) => {
      await answerWith(page, [{ path: '/v1/puzzles/daily', pending: true }]);
      await page.goto('/play');
      await settled(page);
      await back(page).focus();
      await page.keyboard.press('Escape');
      await expect(back(page)).toBeFocused();
    });
  });
}

test('on a phone the grid stands between the clue and the keys for a screen reader', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await openGrid(page);
  const order = await page.locator('main button, main [data-cell-kind="letter"]').evaluateAll((all) => all.map((el) => el.matches('input') ? 'a letter' : el.getAttribute('aria-label') ?? el.textContent));
  const [clue, first, last, keyA] = [order.indexOf('Définition suivante'), order.indexOf('a letter'), order.lastIndexOf('a letter'), order.indexOf('A')];
  expect(clue).toBeGreaterThan(-1);
  expect(first).toBeGreaterThan(clue);
  expect(keyA).toBeGreaterThan(last);
  await page.context().close();
});

test('the menu of the phone keeps Escape for itself, then gives the letter back', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await openGrid(page);
  const letter = await place(page);
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Options de la grille' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(() => place(page)).toBe(letter);
  await page.context().close();
});

test('the tip of « Vérifier » closes first on Escape', async ({ page }) => {
  await answerWith(page, signedIn());
  await openGrid(page);
  const letter = await place(page);
  await page.keyboard.press('Escape');
  const check = key(page, 'Vérifier la grille');
  for (let i = 0; i < 20 && !(await check.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(page.getByRole('tooltip')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('tooltip')).toBeHidden();
  await expect(check).toBeFocused();
  await page.keyboard.press('Escape');
  expect(await place(page)).toBe(letter);
});
