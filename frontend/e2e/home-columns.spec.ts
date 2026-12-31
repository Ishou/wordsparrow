// The home on a computer: two halves, read and tabbed through in the order they are drawn (ADR-0129).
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
  if (player.games) await expect(page.getByRole('heading', { name: 'Reprends' })).toBeVisible();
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
      .filter((el) => getComputedStyle(el).borderTopLeftRadius === '10px' && getComputedStyle(el).backgroundColor !== 'rgba(0, 0, 0, 0)' && !el.closest('header'))
      .map((el) => { const { top, bottom, width } = el.getBoundingClientRect(); return { top: Math.round(top), bottom: Math.round(bottom), width: Math.round(width), notebook: el.closest('[data-resume]') !== null }; })
      .filter(({ width }) => width > 0));
    expect(cards.length).toBeGreaterThan(3);
    const others = cards.filter(({ notebook }) => !notebook);
    for (const { top, bottom } of others) for (const other of others) if (other.top === top) expect(other.bottom).toBe(bottom);
    // It ends where something beside it does.
    for (const { bottom } of cards.filter(({ notebook }) => notebook)) expect(others.map((card) => card.bottom)).toContain(bottom);
    // One, two or four columns wide, and never drawn out to fill a row.
    expect(cards.map(({ width }) => width).filter((width) => ![250, 515, 1046].includes(width))).toEqual([]);
  });
}

for (const width of [1024, 1280]) test(`the cards hold their words when the text is twice as big, ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 1400 });
  await returnAs(page, PLAYERS['a guest who began one grid']!);
  const spilling = await page.getByRole('heading', { name: 'Cette semaine' }).locator('xpath=ancestor::div[2]/..').evaluate((under) => {
    const all = [...under.querySelectorAll<HTMLElement>('*')].filter((el) => !el.closest('svg'));
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.fontSize = `${sizes[i]! * 2}px`; el.style.lineHeight = '1.2'; });
    return [...under.querySelectorAll('ul a, [data-early], [href="/creer"], [href="/join"]')].filter((card) => {
      const words = document.createRange();
      words.selectNodeContents(card);
      const { right, bottom } = card.getBoundingClientRect();
      return [...words.getClientRects()].some((word) => word.right > right + 1 || word.bottom > bottom + 1);
    }).map((card) => card.textContent);
  });
  expect(spilling).toEqual([]);
});

test('a phone keeps three ways to play; a computer also leads straight to a friend’s game', async ({ page }) => {
  const join = page.getByRole('main').getByRole('link', { name: 'Rejoins un ami' });
  await page.setViewportSize({ width: 390, height: 844 });
  await returnAs(page, PERSONAS.beginner);
  await expect(page.getByRole('button', { name: 'Joue à plusieurs' })).toBeVisible();
  await expect(join).toHaveCount(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  await expect(join).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Crée une partie', exact: true })).toBeVisible();
  await join.click();
  await expect(page).toHaveURL(/\/join$/);
});
