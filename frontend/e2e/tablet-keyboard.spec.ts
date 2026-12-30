// On a tablet the player chooses where the keys go: at the bottom, or in two halves under the thumbs.
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { runAxe } from './lib/axeRun';
import { atNight, choose } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, boxOf, clueCard, GRID_ID, gridView, inHand, key, letterAt, openGrid, PHONE, placesTaken, settled, still, tapCell, watchPlaces, wordStart, zoomOut } from './lib/play';
import { startRace } from './lib/race';

const TOUCH = { isMobile: true, hasTouch: true } as const;
test.use({ viewport: { width: 1180, height: 820 }, ...TOUCH });
const TABLETS = [
  { width: 820, height: 1180 }, { width: 600, height: 1024 },
  { width: 1180, height: 820 }, { width: 1024, height: 698 }, { width: 1366, height: 1024 }, { width: 960, height: 472 },
] as const;
const [LEFT, RIGHT] = [[...'AZERTQSDFGWXC'], [...'YUIOPHJKLMVBN']] as const;

const boxes = (page: Page, letters: readonly string[]) => Promise.all(letters.map((letter) => boxOf(key(page, letter))));

async function expectUnderThumbs(page: Page) {
  await still(page);
  const { width, height } = page.viewportSize()!;
  const lying = width > height;
  const [left, right, clue, grid, cell] = [await boxes(page, LEFT), await boxes(page, RIGHT), await boxOf(clueCard(page)), await boxOf(gridView(page)), await boxOf(inHand(page))];
  const inner = [Math.max(...left.map((k) => k.x + k.width)), Math.min(...right.map((k) => k.x))] as const;
  expect(Math.min(...left.map((k) => k.x))).toBeLessThanOrEqual(11);
  expect(Math.max(...right.map((k) => k.x + k.width))).toBeGreaterThanOrEqual(width - 11);
  // Within 310 px of its edge, which a thumb covers without letting go.
  expect(Math.max(inner[0], width - inner[1])).toBeLessThanOrEqual(311);
  for (const k of [...left, ...right]) {
    expect(k.width).toBeGreaterThanOrEqual(40);
    expect(k.height).toBeGreaterThanOrEqual(44);
    expect(k.y + k.height).toBeLessThanOrEqual(height);
  }
  expect(clue.y + clue.height).toBeLessThanOrEqual(left[0]!.y);
  if (lying) {
    expect(grid.x).toBeGreaterThanOrEqual(inner[0]);
    expect(grid.x + grid.width).toBeLessThanOrEqual(inner[1]);
    expect(grid.height).toBeGreaterThanOrEqual(height - 74);
  } else expect(grid.y + grid.height).toBeLessThanOrEqual(clue.y);
  expect(cell.x).toBeGreaterThanOrEqual(grid.x - 0.5);
  expect(cell.x + cell.width).toBeLessThanOrEqual(grid.x + grid.width + 0.5);
  expect(cell.y).toBeGreaterThanOrEqual(grid.y - 0.5);
  expect(cell.y + cell.height).toBeLessThanOrEqual(grid.y + grid.height + 0.5);
}

for (const { width, height } of TABLETS) for (const large of [false, true]) {
  test(`the keys stand under the thumbs at ${width} × ${height}${large ? ', in large letters' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await choose(page, 'thumbKeys', ...(large ? ['largeText'] as const : []));
    await watchPlaces(page);
    await openGrid(page);
    expect(await placesTaken(page)).toHaveLength(1);
    await tapCell(wordStart(page));
    await expectUnderThumbs(page);
    for (const letter of 'ICI') await key(page, letter).tap();
    await expect(wordStart(page)).toHaveValue('I');
    await expectUnderThumbs(page);
  });
}

test('the menu of the grid moves the keys and back, with the cell in hand still in view', async ({ page }) => {
  await openGrid(page);
  await tapCell(wordStart(page));
  const usual = await boxes(page, ['A', 'P', 'W', 'N']);
  const pick = async (name: string) => {
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    await page.getByText(name).click();
    await expect(page.getByRole('radio', { name })).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(wordStart(page)).toBeFocused();
  };
  await pick('Sous les pouces');
  await expectUnderThumbs(page);
  await pick('En bas');
  await still(page);
  expect(await boxes(page, ['A', 'P', 'W', 'N'])).toEqual(usual);
});

test('the grid takes a press between the two halves', async ({ page }) => {
  await choose(page, 'thumbKeys', 'largeText');
  await openGrid(page);
  const [grid, a] = [await boxOf(gridView(page)), await boxOf(key(page, 'A'))];
  await page.touchscreen.tap(grid.x + grid.width / 2, a.y + 60);
  const cell = await boxOf(inHand(page));
  expect(cell.y + cell.height).toBeGreaterThan(a.y);
});

for (const [width, height, large] of [[1024, 600, false], [1024, 600, true], [960, 472, true], [900, 450, false], [1180, 820, false], [820, 1180, false]] as const) {
  test(`what « Vérifier » says stays clear of the keys and the clue at ${width} × ${height}${large ? ', in large letters' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await choose(page, 'thumbKeys', ...(large ? ['largeText'] as const : []));
    await answerWith(page, signedIn());
    await openGrid(page);
    await tapCell(wordStart(page));
    await key(page, 'X').tap();
    await page.getByRole('button', { name: 'Vérifier' }).click();
    const said = page.getByText(/juste.*à revoir/);
    await expect(said).toBeInViewport({ ratio: 1 });
    const pill = await boxOf(said);
    for (const other of [await boxOf(clueCard(page)), ...await boxes(page, [...LEFT, ...RIGHT])]) {
      expect(pill.x >= other.x + other.width || other.x >= pill.x + pill.width || pill.y >= other.y + other.height || other.y >= pill.y + pill.height).toBe(true);
    }
  });
}

for (const [width, height] of [[1024, 600], [820, 1180], [1180, 820]] as const) for (const large of [false, true]) {
  test(`the solution of a past grid takes the place of the keys at ${width} × ${height}${large ? ', in large letters' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await choose(page, 'thumbKeys', ...(large ? ['largeText'] as const : []));
    await answerWith(page, GUEST);
    await page.goto('/play?date=2026-05-04');
    await settled(page);
    await tapCell(wordStart(page));
    await expectUnderThumbs(page);
    const bulb = page.getByRole('button', { name: 'Révéler', exact: true });
    for (const button of [bulb, page.getByRole('button', { name: 'Vérifier' })]) await expect(button).toBeInViewport({ ratio: 1 });
    await bulb.click();
    await settled(page);
    for (const name of ['Une lettre', 'Toute la grille']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    await page.getByRole('button', { name: 'Toute la grille' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Voir la solution' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settled(page);
    const back = page.getByRole('button', { name: 'Revenir à ma grille' });
    await expect(back).toBeInViewport({ ratio: 1 });
    await expect(key(page, 'A')).toHaveCount(0);
    const [grid, clue, legend, way] = [await boxOf(gridView(page).filter({ visible: true })), await boxOf(clueCard(page)), await boxOf(page.getByRole('listitem').filter({ hasText: 'La solution' })), await boxOf(back)];
    expect(clue.y + clue.height).toBeLessThanOrEqual(legend.y);
    expect(legend.y + legend.height).toBeLessThanOrEqual(way.y);
    for (const box of [clue, legend, way]) expect(width > height ? box.x + box.width <= grid.x : grid.y + grid.height <= box.y).toBe(true);
    await back.click();
    await still(page);
    await expectUnderThumbs(page);
  });
}

test('a phone and a computer neither offer the choice nor follow it', async ({ browser }) => {
  for (const context of [PHONE, { viewport: { width: 844, height: 390 }, ...TOUCH }, { viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false }]) {
    const page = await (await browser.newContext(context)).newPage();
    await choose(page, 'thumbKeys');
    await openGrid(page);
    if (await key(page, 'T').isVisible()) {
      const [t, y] = [await boxOf(key(page, 'T')), await boxOf(key(page, 'Y'))];
      expect(y.x - t.x - t.width).toBeLessThanOrEqual(6);
    }
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    await expect(page.getByRole('switch', { name: 'Grands caractères' })).toBeVisible();
    await expect(page.getByRole('radiogroup', { name: 'Clavier' })).toHaveCount(0);
    await page.context().close();
  }
});

test('a finished grid keeps its results beside it', async ({ page }) => {
  await choose(page, 'thumbKeys');
  await openGrid(page);
  await page.evaluate(({ id, all }) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${id}`, JSON.stringify({ e: all.flatMap(({ row, col, letter }) => [row, col, letter]), k: all.flatMap(({ row, col }) => [row, col]), s: 60 })), { id: GRID_ID, all: ANSWERS });
  await page.reload();
  await page.getByRole('button', { name: 'Revoir la grille' }).click();
  const results = page.getByRole('button', { name: 'Voir les résultats' });
  await expect(results).toBeInViewport({ ratio: 1 });
  expect((await boxOf(results)).x + (await boxOf(results)).width).toBeLessThanOrEqual((await boxOf(gridView(page))).x);
});

for (const night of [false, true]) {
  test(`axe, by ${night ? 'night' : 'day'}: a grid alone, shared and in a race, the menu and the settings`, async ({ page }) => {
    await choose(page, 'thumbKeys', 'largeText', 'strongContrast');
    if (night) await atNight(page);
    await openGrid(page);
    await zoomOut(page);
    await runAxe(page, 'keys under the thumbs');
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    await expect(page.getByRole('radio', { name: 'Sous les pouces' })).toBeChecked();
    await settled(page);
    await runAxe(page, 'menu with the keys');
    await startMultiplayerGame(page);
    await settled(page);
    await expect(letterAt(page, 1, 2)).toBeVisible();
    await expectUnderThumbs(page);
    await runAxe(page, 'shared game, keys under the thumbs');
    await startRace(page, 2);
    await settled(page);
    await expectUnderThumbs(page);
    await runAxe(page, 'race, keys under the thumbs');
    await page.goto('/reglages');
    await settled(page);
    await runAxe(page, 'settings with the keys');
  });
}
