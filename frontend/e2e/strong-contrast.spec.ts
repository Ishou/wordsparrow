// A stronger contrast: lines around every cell and key, a thicker one for the word in hand, darker clues.
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight, choose, looks } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { openGrid, PHONE, settled, tapCell, wordStart } from './lib/play';
import { startRace } from './lib/race';

const AUTHORED = '/pour-toi/0190e3a4-7a2c-7c9e-8f13-000000000001';
const openAuthored = async (page: Page) => {
  await page.goto(AUTHORED);
  await page.getByRole('button', { name: 'Jouer' }).click();
  await settled(page);
};

for (const night of [false, true]) {
  test(`every state of a cell is told apart by a line, and text by 7:1 (${night ? 'night' : 'day'})`, async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    if (night) await atNight(page);
    await openGrid(page);
    await tapCell(wordStart(page));
    const [cell, word, active, clue] = await Promise.all(['[data-cell-state="empty"]', '[data-cell-state="activeWord"]', '[data-cell-state="active"]', '[data-defcell] > :not([data-current])'].map((selector) => looks(page, selector)));
    expect(cell!.line).toBe(2);
    expect(cell!.lineOnGround).toBeGreaterThan(7);
    expect(word!.line).toBe(5);
    expect(word!.lineOnGround).toBeGreaterThan(4.5);
    for (const { textOnGround } of [cell!, word!, active!, clue!]) expect(textOnGround).toBeGreaterThan(7);
    expect(new Set([cell, word, active, clue].map((look) => look!.ground)).size).toBe(4);
    await runAxe(page, `grid, strong contrast, ${night ? 'night' : 'day'}`);
  });

  test(`the keys, the clues of an author and the players of a game follow (${night ? 'night' : 'day'})`, async ({ browser }) => {
    const page = await (await browser.newContext({ ...PHONE, contrast: 'more' })).newPage();
    if (night) await atNight(page);
    await openAuthored(page);
    const key = await looks(page, '[data-key="letter"]');
    expect([key.line, key.lineOnGround > 4.5]).toEqual([2, true]);
    const grounds = await page.locator('[data-defcell] > :not([data-current])').evaluateAll((all) => [...new Set(all.map((clue) => getComputedStyle(clue).backgroundColor))]);
    expect(grounds).toContain('rgb(95, 65, 151)');
    await runAxe(page, 'authored grid, strong contrast');
    await startMultiplayerGame(page);
    await settled(page);
    await runAxe(page, 'shared game, strong contrast');
    await page.context().close();
  });
}

test('a race passes the same checks', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  await startRace(page, 2);
  await settled(page);
  await runAxe(page, 'race, strong contrast');
});

test('it follows the device until the player chooses, from the menu of the grid, and nothing moves', async ({ page }) => {
  await page.emulateMedia({ contrast: 'more' });
  await openGrid(page);
  const cell = '[data-cell-state="empty"]';
  const strong = async () => (await looks(page, cell)).lineOnGround > 7;
  expect(await strong()).toBe(true);
  const box = await page.locator(cell).first().boundingBox();
  await page.getByRole('button', { name: 'Options de la grille' }).click();
  await page.getByText('Contraste renforcé').click();
  await expect.poll(strong).toBe(false);
  expect(await page.locator(cell).first().boundingBox()).toEqual(box);
  await page.reload();
  await settled(page);
  expect(await strong()).toBe(false);
});

test('the settings pass the same checks', async ({ page }) => {
  await choose(page, 'strongContrast');
  await page.goto('/reglages');
  await settled(page);
  await expect(page.getByRole('switch', { name: 'Contraste renforcé' })).toBeChecked();
  await runAxe(page, 'settings, strong contrast');
});
