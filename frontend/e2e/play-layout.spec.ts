// What a player must always see on the grid page, whatever its look: every clue whole, the clue in hand, no page to scroll.
import { expect, test, type Page } from '@playwright/test';

import { CLUE_WIDTHS } from '../src/design-system/components/DefCell/clueWidths';
import { answerWith, signedIn } from './lib/api';
import { boxOf, clueCard, key, letters, openGrid, PHONE, tapCell } from './lib/play';

const SCREENS = [['small phone', 320, 568], ['phone', 390, 664], ['tablet', 820, 1180], ['computer', 1440, 900]] as const;

// Backwards: the sample grid gives two clues to one word, where stepping forward would stay.
const stepClue = (page: Page) => clueCard(page).getByRole('button', { name: 'Définition précédente' }).click();

/** Clues with letters out of their part of the cell, with what it takes to tell why. */
const cutClues = (page: Page) =>
  page.locator('[data-lines]').evaluateAll((spans) =>
    spans
      .filter((span) => {
        // No slack across: `textRendering` on the clue holds each letter to the width it was laid out with.
        const text = span.getBoundingClientRect();
        const part = span.parentElement!.getBoundingClientRect();
        return text.top < part.top - 1 || text.bottom > part.bottom + 1 || text.left < part.left || text.right > part.right;
      })
      .map((span) => {
        const [text, part] = [span.getBoundingClientRect(), span.parentElement!.getBoundingClientRect()];
        const shares = `${(text.width / part.width).toFixed(3)} × ${(text.height / part.height).toFixed(3)}`;
        const advances = [...(span.getAttribute('data-lines') ?? '')].map((letter) => {
          const pen = document.createElement('canvas').getContext('2d')!;
          pen.font = '500 13px "WordSparrow Clue"';
          return pen.measureText(letter).width.toFixed(1);
        }).join(' ');
        const font = [...document.fonts].filter(({ family }) => family.includes('Clue')).map(({ status }) => status);
        return `${span.getAttribute('data-lines')}: ${shares} of ${part.width} × ${part.height}, ${getComputedStyle(span).fontSize}, font ${font}, letters ${advances}`;
      }));

/** Letter size of the smallest clue, as a share of its cell. */
const smallestClue = (page: Page) =>
  page.locator('[data-lines]').evaluateAll((spans) =>
    Math.min(...spans.map((span) => parseFloat(getComputedStyle(span).fontSize) / span.closest<HTMLElement>('[data-defcell]')!.offsetWidth)));

for (const [name, width, height] of SCREENS) {
  test(`every clue is whole and the clue in hand stays in view on a ${name}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await openGrid(page);

    expect(await page.locator('[data-defcell]').count()).toBeGreaterThan(0);
    expect(await page.locator('[data-lines]').count()).toBeGreaterThan(0);
    expect(await cutClues(page)).toEqual([]);
    expect(await smallestClue(page)).toBeGreaterThan(0.14);

    await expect(clueCard(page)).toBeInViewport({ ratio: 1 });
    const overflow = await page.evaluate(() => {
      const { scrollWidth, clientWidth, scrollHeight, clientHeight } = document.scrollingElement!;
      return { across: scrollWidth - clientWidth, down: scrollHeight - clientHeight };
    });
    expect(overflow).toEqual({ across: 0, down: 0 });
  });
}

test('the clues are laid out with the widths of the font that draws them', async ({ page }) => {
  await openGrid(page);
  const expected = Object.entries(CLUE_WIDTHS).flatMap(([width, chars]) => [...chars].map((char) => [char, Number(width)] as const));
  const wrong = await page.evaluate(async (widths) => {
    await document.fonts.load('500 1000px "WordSparrow Clue"');
    const pen = document.createElement('canvas').getContext('2d')!;
    pen.font = '500 1000px "WordSparrow Clue"';
    return widths.map(([char, width]) => ({ char, width, drawn: pen.measureText(char).width })).filter(({ width, drawn }) => Math.abs(drawn - width) > 1);
  }, expected);
  expect(expected.length).toBeGreaterThan(200);
  expect(wrong).toEqual([]);
});

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the clue card keeps its size from one clue to the next', async ({ page }) => {
    await openGrid(page);
    const { y, height } = await boxOf(clueCard(page));
    for (let step = 0; step < 8; step++) {
      await stepClue(page);
      const now = await boxOf(clueCard(page));
      expect(Math.abs(now.y - y)).toBeLessThan(1);
      expect(Math.abs(now.height - height)).toBeLessThan(1);
    }
  });

  test('the grid keeps more than half of the screen, message or not', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await answerWith(page, [...signedIn(), { method: 'post', path: '/v1/puzzles/:id/verify', status: 401 }]);
    await openGrid(page);
    const room = async () => {
      const header = await boxOf(page.locator('header'));
      return (await boxOf(clueCard(page))).y - header.y - header.height;
    };
    const before = await room();
    expect(before / 664).toBeGreaterThan(0.5);
    await tapCell(letters(page).first());
    await key(page, 'B').click();
    await key(page, 'Vérifier').click();
    const message = page.getByRole('alert');
    await expect(message).toBeInViewport({ ratio: 1 });
    expect(await room()).toBe(before);
    const { y, height } = await boxOf(message);
    expect(y + height).toBeLessThanOrEqual((await boxOf(clueCard(page))).y - before);
  });

  test('moving through the clues of a grid seen close never scrolls it out of its frame', async ({ page }) => {
    await openGrid(page);
    for (let step = 0; step < 6; step++) await stepClue(page);
    // The grid is placed by transform: a browser scroll on focus would shift it under its own edges.
    await expect.poll(() => page.locator('input:focus').evaluate((cell) => {
      let scrolled = 0;
      for (let parent = cell.parentElement; parent; parent = parent.parentElement) scrolled += Math.abs(parent.scrollLeft) + Math.abs(parent.scrollTop);
      return scrolled;
    })).toBe(0);
  });
});
