import { readFileSync } from 'node:fs';

import { devices, expect, type Locator, type Page } from '@playwright/test';

const { viewport, deviceScaleFactor, isMobile, hasTouch } = devices['iPhone 13'];
/** A phone without its browser, so that every project runs it on its own engine. */
export const PHONE = { viewport, deviceScaleFactor, isMobile, hasTouch };

/** The page React drew is there. The built site shows a prerendered one first, which drops clicks and keys, then leaves. */
export async function drawn(page: Page): Promise<void> {
  await page.waitForFunction(() => Object.keys(document.querySelector('#root > :not([data-prerendered])') ?? {}).some((key) => key.startsWith('__reactFiber$')));
}

export async function settled(page: Page): Promise<void> {
  await drawn(page);
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Text is half transparent until its entrance ends; scroll-driven and endless animations never finish.
    const entrances = document.getAnimations().filter((a) => a.timeline === document.timeline && a.effect?.getComputedTiming().endTime !== Infinity);
    await Promise.allSettled(entrances.map((a) => a.finished));
    await new Promise((painted) => requestAnimationFrame(() => requestAnimationFrame(painted)));
  });
}

export async function openGrid(page: Page): Promise<void> {
  await page.goto('/play');
  await expect(letters(page).first()).toBeVisible();
  await settled(page);
}

export const letters = (page: Page): Locator => page.getByRole('textbox', { name: /^Ligne \d+, colonne \d+$/ });
export const letterAt = (page: Page, row: number, column: number): Locator => page.getByRole('textbox', { name: `Ligne ${row}, colonne ${column}`, exact: true });
export const clueCard = (page: Page): Locator => page.getByRole('group', { name: 'Définition', exact: true });
/** The one button that goes close to the cell in hand, then back to the whole grid; absent when the whole grid is readable. */
export const zoomIn = (page: Page): Promise<void> => page.getByRole('button', { name: 'Voir la grille de près' }).click();
export const zoomOut = (page: Page): Promise<void> => page.getByRole('button', { name: 'Voir toute la grille' }).click();
export const key = (page: Page, label: string): Locator => page.getByRole('button', { name: label, exact: true });
/** Presses a cell; one out of the close view is reached from the whole grid, as a player would. */
export async function tapCell(cell: Locator): Promise<void> {
  const page = cell.page();
  const { x, y, width: size, height } = await boxOf(cell);
  const view = await boxOf(gridView(page));
  const [cx, cy] = [x + size / 2, y + height / 2];
  if (cx < view.x || cx > view.x + view.width || cy < view.y || cy > view.y + view.height) {
    await zoomOut(page);
    await still(page);
  }
  // The letter itself lets clicks through to its cell.
  await cell.locator('..').click();
  await still(page);
}

/** What the grid shows through. */
export const gridView = (page: Page): Locator => page.locator('div:has(> div[style*="scale("])');

/** The cell in hand. */
export const inHand = (page: Page): Locator => page.locator('input:focus');

/** Notes every place the grid takes from its first frame on, for `placesTaken` to read. */
export const watchPlaces = (page: Page): Promise<unknown> => page.addInitScript(() => {
  const places = new Set<string>();
  Object.assign(window, { places });
  const look = () => {
    const stage = document.querySelector<HTMLElement>('div[style*="scale("]');
    if (stage) places.add(getComputedStyle(stage).transform);
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
});
export const placesTaken = (page: Page): Promise<string[]> => page.evaluate(() => [...(window as unknown as { places: Set<string> }).places]);

/** Waits for the grid to stop gliding. */
export const still = (page: Page): Promise<unknown> =>
  gridView(page).evaluate((view) => Promise.allSettled(view.firstElementChild!.getAnimations().map((a) => a.finished)));

export async function boxOf(target: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await target.boundingBox();
  if (!box) throw new Error(`not on screen: ${target}`);
  return box;
}

/** First cell of « Adverbe de lieu », a word the cursor can follow to its end. */
export const wordStart = (page: Page): Locator => letterAt(page, 12, 9);

export async function writeLetter(page: Page): Promise<void> {
  await openGrid(page);
  await tapCell(wordStart(page));
  await page.keyboard.press('b');
  await expect(wordStart(page)).toHaveValue('B');
}

interface Answer {
  readonly row: number;
  readonly col: number;
  readonly letter: string;
}

// The grid the mocked API serves; rows and columns count from 0, as in the API.
const GRID = JSON.parse(readFileSync(new URL('../../src/infrastructure/mocks/fixtures/puzzle.json', import.meta.url), 'utf-8')) as {
  readonly id: string;
  readonly cells: ReadonlyArray<{ readonly kind: string; readonly position: { readonly row: number; readonly column: number }; readonly letter?: string }>;
};
export const GRID_ID = GRID.id;
export const ANSWERS: ReadonlyArray<Answer> = GRID.cells.flatMap(({ kind, position, letter }) =>
  kind === 'letter' && letter ? [{ row: position.row, col: position.column, letter: letter.toUpperCase().normalize('NFD').replace(/\p{M}/gu, '') }] : []);

/** Letters already on the grid, as a resumed game would have them. */
export async function fillCells(page: Page, cells: ReadonlyArray<Answer>): Promise<void> {
  await page.evaluate((list) => {
    for (const { row, col, letter } of list) {
      const input = document.querySelector<HTMLInputElement>(`input[data-cell-kind="letter"][data-row="${row}"][data-col="${col}"]`);
      if (input) input.value = letter;
    }
  }, cells);
}
