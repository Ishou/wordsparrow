// « Grands caractères »: larger cells, letters, clue and keys, in a grid that stays close and follows the word.
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight, choose } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { boxOf, clueCard, gridView, inHand, letterAt, openGrid, PHONE, placesTaken, settled, still, tapCell, watchPlaces, wordStart, zoomIn, zoomOut } from './lib/play';
import { startRace } from './lib/race';

const TOUCH = { isMobile: true, hasTouch: true } as const;
const SCREENS = [
  { on: 'a computer', width: 1280, height: 800, touch: false, cell: 92, rows: 7 },
  { on: 'a small computer', width: 1024, height: 640, touch: false, cell: 92, rows: 5 },
  { on: 'a computer zoomed in twice', width: 640, height: 400, touch: false, cell: 64, rows: 3 },
  { on: 'a tablet held upright', width: 820, height: 1180, touch: true, cell: 104, rows: 6, keys: [75, 64, 36] },
  { on: 'a small tablet held upright', width: 600, height: 1024, touch: true, cell: 104, rows: 5, keys: [53, 64, 36] },
  { on: 'a tablet laid down', width: 1180, height: 820, touch: true, cell: 84, rows: 6, keys: [111, 48, 34] },
  { on: 'a small tablet laid down', width: 1024, height: 768, touch: true, cell: 84, rows: 6, keys: [95, 48, 34] },
  { on: 'a phone', width: 390, height: 844, touch: true, cell: 74, rows: 6, keys: [32, 52, 28] },
  { on: 'a low phone', width: 360, height: 640, touch: true, cell: 64, rows: 4, keys: [29, 52, 26] },
  { on: 'a phone on its side', width: 844, height: 390, touch: true, cell: 64, rows: 4, keys: [32, 44, 24] },
  { on: 'a low phone on its side', width: 780, height: 280, touch: true, cell: 64, rows: 3, keys: [32, 36, 24] },
] satisfies ReadonlyArray<{ on: string; width: number; height: number; touch: boolean; cell: number; rows: number; keys?: readonly [number, number, number] }>;

const LONG = ['Il a longtemps cru que la Terre était au centre de tout', 'Vendit son aînesse pour un plat'];

/** The cell in hand, whole, in what the grid shows through. */
async function expectInHandShown(page: Page) {
  await still(page);
  const [cell, view] = [await boxOf(inHand(page)), await boxOf(gridView(page))];
  expect(cell.x).toBeGreaterThanOrEqual(view.x - 0.5);
  expect(cell.y).toBeGreaterThanOrEqual(view.y - 0.5);
  expect(cell.x + cell.width).toBeLessThanOrEqual(view.x + view.width + 0.5);
  expect(cell.y + cell.height).toBeLessThanOrEqual(view.y + view.height + 0.5);
}

for (const { on, width, height, touch, cell, rows, keys } of SCREENS) {
  test(`on ${on}, the grid is close, follows the word, and shows whole at one press`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width, height }, ...(touch ? TOUCH : {}) })).newPage();
    await choose(page, 'largeText');
    await watchPlaces(page);
    await openGrid(page);
    // Never the usual size first.
    expect(await placesTaken(page)).toHaveLength(1);
    expect((await boxOf(letterAt(page, 1, 2))).width).toBeCloseTo(cell, 0);
    expect(await inHand(page).evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThan(cell * 0.65);
    expect(Math.floor((await boxOf(gridView(page))).height / (cell + 2))).toBeGreaterThanOrEqual(rows);
    await tapCell(wordStart(page));
    for (const letter of 'ICI') {
      await expectInHandShown(page);
      await page.keyboard.press(letter);
    }
    await zoomOut(page);
    await still(page);
    const view = await boxOf(gridView(page));
    const last = await boxOf(page.locator('[data-defcell]').last());
    expect(last.y + last.height).toBeLessThanOrEqual(view.y + view.height + 1);
    await zoomIn(page);
    await expectInHandShown(page);
    expect((await boxOf(inHand(page))).width).toBeCloseTo(cell, 0);
    await page.context().close();
  });

  if (keys) test(`on ${on}, the keys take the width there is, and their letters follow`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width, height }, ...TOUCH })).newPage();
    await choose(page, 'largeText');
    await openGrid(page);
    const [wide, high, letter] = keys;
    const all = await page.locator('[data-key]').evaluateAll((every) => every.map((one) => {
      const [{ x, y, width, height, right, bottom }, face] = [one.getBoundingClientRect(), one.firstElementChild!.getBoundingClientRect()];
      return { x, y, width, height, right, bottom, spill: Math.max(face.right - right, x - face.left, parseFloat(getComputedStyle(one).fontSize) - height), size: parseFloat(getComputedStyle(one).fontSize) };
    }));
    expect(all[0]!.width).toBeGreaterThanOrEqual(wide);
    for (const { height: tall, spill, size, right, bottom } of all) {
      expect(tall).toBeGreaterThanOrEqual(high);
      expect(size).toBeGreaterThanOrEqual(letter);
      expect(spill).toBeLessThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(width);
      expect(bottom).toBeLessThanOrEqual(height);
    }
    // Never over the clue.
    const clue = await boxOf(clueCard(page));
    if (all[0]!.x < clue.x + clue.width) expect(all[0]!.y).toBeGreaterThanOrEqual(clue.y + clue.height);
    await page.context().close();
  });

  test(`on ${on}, every clue holds in its card, which keeps its height under a finger`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width, height }, ...(touch ? TOUCH : {}) })).newPage();
    await choose(page, 'largeText');
    // The two first clues of the grid, as long as any on the site.
    await page.addInitScript((long) => {
      const get = window.fetch;
      window.fetch = async (...asked) => {
        const answer = await get(...asked);
        const text = await answer.clone().text().catch(() => '');
        return text.includes('Rang ou position') ? new Response(text.replaceAll('Rang ou position', long[0]!).replaceAll('Tissu contractile', long[1]!), { status: answer.status, headers: answer.headers }) : answer;
      };
    }, LONG);
    await openGrid(page);
    const { height: usual } = await boxOf(clueCard(page));
    for (const text of [...LONG, null]) {
      if (text) await expect(clueCard(page)).toContainText(text);
      const over = await clueCard(page).evaluate((card) => {
        const words = [...card.querySelectorAll('p')].find((p) => getComputedStyle(p).display === 'flex' && !p.querySelector('svg'))!;
        const range = document.createRange();
        range.selectNodeContents(words);
        const [inside, tiles, outside] = [range.getBoundingClientRect(), card.querySelector('[aria-hidden=true]:has(button)')!.getBoundingClientRect(), card.getBoundingClientRect()];
        return Math.max(outside.top - inside.top, inside.bottom - tiles.top, outside.left - inside.left, inside.right - outside.right, tiles.bottom - outside.bottom);
      });
      expect(over).toBeLessThanOrEqual(1);
      if (touch) expect((await boxOf(clueCard(page))).height).toBe(usual);
      await page.getByRole('button', { name: 'Définition suivante' }).click();
    }
    await page.context().close();
  });
}

for (const [width, height, touch, thumbs] of [...SCREENS.map(({ width, height, touch }) => [width, height, touch, false] as const), [1366, 650, false, false], [1366, 440, false, false], [932, 430, true, false], [820, 1180, true, true], [1180, 820, true, true], [960, 472, true, true]] as const) {
  test(`no text is smaller than without the setting at ${width} × ${height}${thumbs ? ', keys under the thumbs' : ''}`, async ({ browser }) => {
    const sizes = async (large: boolean) => {
      const page = await (await browser.newContext({ viewport: { width, height }, ...(touch ? TOUCH : {}) })).newPage();
      if (large) await choose(page, 'largeText', ...(thumbs ? ['thumbKeys'] as const : []));
      // A first word of fourteen letters, then clues of every length.
      await page.addInitScript(() => {
        const get = window.fetch;
        window.fetch = async (...asked) => {
          const answer = await get(...asked);
          const grid = await answer.clone().json().catch(() => null);
          const cells = grid?.cells as Array<{ kind: string; position: { row: number; column: number }; text?: string }> | undefined;
          const at = (column: number) => cells?.find(({ position }) => position.row === 0 && position.column === column);
          if (!cells || at(0)?.text !== 'Rang ou position') return answer;
          Object.assign(at(0)!, { arrow: 'right' });
          Object.assign(at(9)!, { kind: 'letter', text: undefined, arrow: undefined, clueId: undefined });
          cells.filter(({ kind }) => kind === 'definition').forEach((clue, i) => { clue.text = 'Un mot de plus '.repeat(5).slice(0, 5 + i * 4); });
          return new Response(JSON.stringify(grid), { status: answer.status, headers: { 'content-type': 'application/json' } });
        };
      });
      await openGrid(page);
      const seen: Array<Record<string, number>> = [];
      for (let i = 0; i < 15; i += 1) {
        seen.push(await page.evaluate(() => {
          const of = (el: Element | null | undefined) => (el ? parseFloat(getComputedStyle(el).fontSize) : 0);
          const card = document.querySelector('[role=group][aria-label="Définition"]')!;
          const told: Record<string, number> = { cell: of(document.querySelector('input[data-cell-kind]')), key: of(document.querySelector('[data-key]')), letters: card.querySelectorAll('[aria-hidden=true] button').length, tile: of(card.querySelector('[aria-hidden=true] button')) };
          [...card.querySelectorAll('p')].forEach((p, n) => { told[`words ${n}`] = of(p); });
          card.querySelectorAll('button[aria-label]').forEach((b, n) => { told[`step ${n}`] = of(b); });
          return told;
        }));
        await page.getByRole('button', { name: 'Définition suivante' }).click();
      }
      await page.context().close();
      return seen;
    };
    const [usual, large] = [await sizes(false), await sizes(true)];
    expect(Math.max(...usual.map(({ letters }) => letters!))).toBeGreaterThan(11);
    usual.forEach((sizesThen, i) => Object.entries(sizesThen).forEach(([what, size]) => expect(large[i]![what], `${what} of clue ${i}`).toBeGreaterThanOrEqual(size)));
  });
}

test('a press on the whole grid of a computer comes back close, there', async ({ page }) => {
  await choose(page, 'largeText');
  await openGrid(page);
  await zoomOut(page);
  await still(page);
  await letterAt(page, 9, 12).locator('..').click();
  await still(page);
  await letterAt(page, 9, 12).locator('..').click();
  await expect(letterAt(page, 9, 12)).toBeFocused();
  expect((await boxOf(inHand(page))).width).toBeCloseTo(92, 0);
  await expectInHandShown(page);
});

test('the menu of the grid changes the size under the cell in hand, and back', async ({ page }) => {
  await openGrid(page);
  await tapCell(wordStart(page));
  const usual = (await boxOf(wordStart(page))).width;
  const change = async () => {
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    await page.getByText('Grands caractères').click();
    await page.keyboard.press('Escape');
    await expect(wordStart(page)).toBeFocused();
  };
  await change();
  expect((await boxOf(inHand(page))).width).toBeCloseTo(92, 0);
  await expectInHandShown(page);
  await change();
  expect((await boxOf(inHand(page))).width).toBe(usual);
});

test('a page zoomed in four times already shows large letters, so nothing is added', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 200 });
  await choose(page, 'largeText');
  await openGrid(page);
  expect((await boxOf(inHand(page))).width).toBe(56);
});

for (const night of [false, true]) {
  for (const contrast of [false, true]) {
    test(`axe, by ${night ? 'night' : 'day'}, ${contrast ? 'with' : 'without'} the stronger contrast`, async ({ browser }) => {
      const page = await (await browser.newContext(PHONE)).newPage();
      await choose(page, 'largeText', ...(contrast ? ['strongContrast'] as const : []));
      if (night) await atNight(page);
      await openGrid(page);
      await runAxe(page, 'large text, phone');
      await startMultiplayerGame(page);
      await settled(page);
      // A small grid, whole at almost that size.
      expect((await boxOf(letterAt(page, 1, 2))).width).toBeGreaterThan(60);
      await runAxe(page, 'large text, shared game');
      await page.setViewportSize({ width: 820, height: 1180 });
      await startRace(page, 2);
      await settled(page);
      await runAxe(page, 'large text, race on a tablet');
      await page.context().close();
    });
  }
}
