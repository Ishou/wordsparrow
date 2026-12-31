// « Reprends »: grids and games in one list, a row to push along on a phone and a notebook on a computer (ADR-0129 §18).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { createGame } from './lib/multiHelpers';
import { letters, settled } from './lib/play';

const BUSY = { ...PERSONAS.subscriber, past: Array.from({ length: 20 }, () => 40) };
const list = (page: Page) => page.locator('[data-resume] ul');
const cards = (page: Page) => list(page).locator('li:not([aria-hidden]) :is(a, button):visible');

async function openHome(page: Page, width: number, theme = 'apresMidi', player = BUSY): Promise<void> {
  await page.setViewportSize({ width, height: 900 });
  await become(page, player, theme);
  await page.goto('/');
  await expect(cards(page).first()).toBeVisible();
  await settled(page);
}

for (const width of [320, 360, 375, 390, 480, 600, 640, 768, 820, 900, 1023]) test(`the row shows that it goes on at ${width} px, and the page never scrolls sideways`, async ({ page }) => {
  await openHome(page, width);
  const cut = await cards(page).evaluateAll((all) => all.map((card) => card.getBoundingClientRect()).filter(({ left, right }) => left < innerWidth && right > innerWidth).map(({ left, width: whole }) => (innerWidth - left) / whole));
  expect(cut).toHaveLength(1);
  expect(cut[0]).toBeGreaterThan(0.25);
  expect(cut[0]).toBeLessThan(0.75);
  expect(await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBe(0);
  const short = await cards(page).evaluateAll((all) => all.flatMap((card) => [...card.querySelectorAll('span')]).filter((words) => words.childElementCount === 0 && words.scrollHeight > words.clientHeight + 1 && getComputedStyle(words).overflow === 'hidden').map((words) => words.textContent));
  expect(short, 'words cut short').toEqual([]);
});

test('the keyboard brings each card of the row whole into view, and meets the link to all of them first', async ({ page, isMobile }) => {
  test.skip(isMobile, 'a phone has no Tab key');
  await openHome(page, 390);
  await page.getByRole('link', { name: /^Voir les \d+$/ }).focus();
  for (let i = 0; i < (await cards(page).count()); i += 1) {
    await page.keyboard.press('Tab');
    await expect(cards(page).nth(i)).toBeFocused();
    await expect.poll(() => cards(page).nth(i).evaluate((card) => { const { left, right } = card.getBoundingClientRect(); return left >= 0 && right <= innerWidth; })).toBe(true);
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Calendrier' })).toBeFocused();
});

test('coming back finds the row where it was left', async ({ page }) => {
  await openHome(page, 390);
  await list(page).evaluate((row) => { row.scrollLeft = 460; });
  await page.waitForTimeout(400);
  const left = await list(page).evaluate((row) => row.scrollLeft);
  expect(left).toBeGreaterThan(300);
  await page.getByRole('link', { name: 'Calendrier' }).click();
  await expect(page).toHaveURL(/\/grilles$/);
  await page.goBack();
  await expect(cards(page).first()).toBeAttached();
  await expect.poll(() => list(page).evaluate((row) => row.scrollLeft)).toBe(left);
});

for (const [path, widths] of [['/', [320, 360, 390, 768, 1280]], ['/grilles/en-cours', [320, 390, 1024, 1280]]] as const) for (const width of widths) test(`a past day with its solution is as high as its neighbours on ${path} at ${width} px`, async ({ page }) => {
  await openHome(page, width);
  if (path !== '/') { await page.goto(path); await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible(); await settled(page); }
  const lines = page.locator(path === '/' ? '[data-resume] li:not([aria-hidden]):visible' : 'main li:visible');
  await expect(lines.filter({ hasText: 'solution disponible' }).first()).toBeVisible();
  // In the row every card takes the height of the tallest: the words are measured too, against the three lines kept for them.
  const measured = await lines.evaluateAll((all) => all.map((line) => ({ solution: line.textContent!.includes('solution disponible'), card: Math.round(line.firstElementChild!.getBoundingClientRect().height), words: Math.max(...[...line.querySelectorAll('span')].filter((span) => span.textContent!.includes('solution disponible')).map((span) => span.getBoundingClientRect().height), 0) })));
  const others = measured.filter(({ solution }) => !solution).map(({ card }) => card);
  for (const { card, words } of measured.filter(({ solution }) => solution)) {
    expect(card).toBeLessThanOrEqual(Math.min(...others));
    expect(words).toBeLessThanOrEqual(56);
  }
});

test('what was just played is first on the way back, before any server has answered', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the notebook is on a computer');
  const CUSTOM = '0190e3a4-7a2c-7c9e-8f11-000000000009';
  await page.setViewportSize({ width: 1280, height: 900 });
  await become(page, { ...BUSY, custom: [{ id: CUSTOM, width: 11, height: 11, confirmWords: false, totalLetterCells: 90, createdAt: '2026-01-02T10:00:00Z' }] }, 'apresMidi');
  // After the persona: its answers would otherwise come before the ones held here.
  await page.addInitScript((id) => {
    const w = window as unknown as { hold?: boolean };
    const send = window.fetch;
    const as = (grid: string, more: object) => send('/v1/puzzles/daily').then(async (answer) => Response.json({ ...(await answer.json()), id: grid, ...more }));
    window.fetch = (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (w.hold && /\/lobbies$|\/custom$|\/list$/.test(url.pathname) && (input instanceof Request ? input.method : init?.method ?? 'GET') === 'GET') return new Promise(() => {});
      const days = Math.round((Date.parse(new Date().toISOString().slice(0, 10)) - Date.parse(url.searchParams.get('date') ?? '')) / 86_400_000);
      if (url.pathname.endsWith('/puzzles/daily') && days > 0) return as(`0190e3a4-7a2c-7c9e-8f10-${String(days).padStart(12, '0')}`, {});
      return url.pathname.endsWith(`/puzzles/${id}`) ? as(id, { custom: { confirmWords: false } }) : send(input, init);
    };
    localStorage.setItem(`bliss.solo.grid.0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b.${id}`, JSON.stringify({ e: [0, 1, 'A'], k: [], s: 9 }));
  }, CUSTOM);
  await page.goto('/');
  await expect(cards(page)).toHaveCount(4);
  await settled(page);
  const order = () => cards(page).evaluateAll((all) => all.map((card) => card.getAttribute('href')));
  const comesBackFirst = async (href: string | RegExp) => {
    await expect(cards(page).first()).toHaveAttribute('href', href);
    const first = await order();
    await page.waitForTimeout(600);
    expect(await order()).toEqual(first);
  };

  for (const kind of ['date=', 'grille=']) {
    await page.getByRole('link', { name: /^Voir les \d+$/ }).click();
    const oldest = page.locator(`main li a[href*="${kind}"]`).last();
    const href = (await oldest.getAttribute('href'))!;
    expect(await page.locator('main li a').first().getAttribute('href')).not.toBe(href);
    await page.evaluate(() => { (window as unknown as { hold: boolean }).hold = true; });
    await oldest.click();
    await letters(page).first().focus();
    await page.keyboard.press('b');
    await page.goBack();
    await expect(page).toHaveURL(/en-cours$/);
    await page.goBack();
    await comesBackFirst(href);
  }

  await createGame(page);
  await page.getByRole('button', { name: 'Lancer la partie' }).click();
  await expect(letters(page).first()).toBeVisible();
  const game = new URL(page.url()).pathname;
  await page.goBack();
  await comesBackFirst(game);
});

test('text twice as large never covers the next line of the notebook', async ({ page, isMobile }) => {
  test.skip(isMobile, 'the notebook is on a computer');
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { document.documentElement.style.fontSize = '200%'; }));
  const friends = [{ pseudonym: 'Mésange', self: true }, { pseudonym: 'Bergeronnette', self: false }, { pseudonym: 'Rougequeue noir', self: false }];
  await openHome(page, 1024, 'apresMidi', { ...BUSY, games: BUSY.games!.map((game) => ({ ...game, players: friends })) });
  await page.evaluate(() => {
    const sizes = [...document.querySelectorAll<HTMLElement>('[data-resume] *')].map((el) => [el, parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el).lineHeight)] as const);
    for (const [el, size, line] of sizes) Object.assign(el.style, { fontSize: `${size * 2}px`, ...(line && { lineHeight: `${line * 2}px` }) });
  });
  const over = await list(page).locator('li:visible').evaluateAll((lines) => lines.flatMap((line) => {
    const { bottom } = line.getBoundingClientRect();
    return [...line.querySelectorAll('span')].filter((words) => words.childElementCount === 0 && words.textContent && words.getBoundingClientRect().bottom > bottom + 1).map((words) => words.textContent);
  }));
  expect(over).toEqual([]);
});

test('the notebook shows four lines and leads to the rest', async ({ page }) => {
  await openHome(page, 1280);
  await expect(cards(page)).toHaveCount(4);
  await page.getByRole('link', { name: /^Voir les \d+$/ }).click();
  await expect(page).toHaveURL(/\/grilles\/en-cours$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Reprends' })).toBeVisible();
});

for (const theme of ['apresMidi', 'nuit']) for (const width of [390, 1280]) for (const path of ['/', '/grilles/en-cours']) test(`axe finds nothing on ${path} with many grids and games, ${theme}, ${width} px`, async ({ page }) => {
  await openHome(page, width, theme);
  if (path !== '/') { await page.goto(path); await expect(page.getByRole('main').getByRole('listitem').first()).toBeVisible(); await settled(page); }
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html.slice(0, 160))])).toEqual([]);
});
