// The home on a computer: four columns, read and tabbed through in the order they are drawn (ADR-0129).
import { expect, test, type Page } from '@playwright/test';

import { PERSONAS, type Persona } from '../personas/personas';
import { become } from '../personas/seed';
import { settled } from './lib/play';

const FREE = PERSONAS['regular-free'];
const PLAYERS: Record<string, Persona> = {
  'a newcomer': PERSONAS.visitor,
  'a guest who began one grid': { access: 'guest', past: [0, 40] },
  'a guest with two grids left': { access: 'guest', past: [100, 40, 100, 100, 0, 100, 100, 100] },
  'a player with one game and two grids left': { ...FREE, past: [100, 60, 100, 100, 0, 100, 100, 100], games: [FREE.games[0]!] },
  'a subscriber': PERSONAS.subscriber,
};

/** The second visit: the games have their place from the first frame. */
async function returnAs(page: Page, player: Persona): Promise<void> {
  await become(page, player, 'apresMidi');
  await page.goto('/');
  await settled(page);
  if (player.games) await expect(page.getByRole('heading', { name: 'Tes parties' })).toBeVisible();
  await page.reload();
  await settled(page);
  await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
}

interface Stop { readonly name: string; readonly left: number; readonly right: number; readonly top: number; readonly bottom: number }

/** Every stop of the Tab key in the page, in order; the page does not scroll, so that they compare. */
async function tabStops(page: Page): Promise<ReadonlyArray<Stop>> {
  const stops: Stop[] = [];
  await page.getByRole('main').focus();
  for (;;) {
    await page.keyboard.press('Tab');
    const stop = await page.evaluate(() => {
      const el = document.activeElement!;
      if (!el.closest('main')) return null;
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return { name: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim(), left, right, top, bottom };
    });
    if (!stop) return stops;
    stops.push(stop);
  }
}

for (const [who, player] of Object.entries(PLAYERS)) {
  for (const width of [390, 1024, 1280, 1920]) test(`Tab follows the page of ${who}, ${width} px`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a phone has no Tab key');
    await page.setViewportSize({ width, height: 1400 });
    await returnAs(page, player);
    const stops = await tabStops(page);
    expect(stops.length).toBeGreaterThan(7);
    // Up is only for the top of the next column.
    const back = stops.filter((stop, i) => { const last = stops[i - 1]; return last && stop.bottom <= last.top && stop.left < last.right; });
    expect(back.map(({ name }) => name)).toEqual([]);
  });

  test(`the cards of a row are as tall as each other for ${who}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1400 });
    await returnAs(page, player);
    const cards = await page.locator('main').evaluate((main) => [...main.querySelectorAll('*')]
      .filter((el) => getComputedStyle(el).borderTopLeftRadius === '22px')
      .map((el) => { const { top, height } = el.getBoundingClientRect(); return { top: Math.round(top), height: Math.round(height) }; }));
    expect(cards.length).toBeGreaterThan(3);
    for (const { top, height } of cards) for (const other of cards) if (other.top === top) expect(other.height).toBe(height);
  });
}
