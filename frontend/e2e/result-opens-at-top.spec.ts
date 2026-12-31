import { expect, test, type Page } from '@playwright/test';

import { fr } from '../src/ui/i18n/messages.fr';
import { hearSocket, startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, GRID_ID, inHand, openGrid, PHONE, settled } from './lib/play';
import { startRace } from './lib/race';

const SOLO = fr['play.win.headline'];
const TOGETHER = fr['v2.multiplayer.resultats.title'];
const RACE = fr['v2.multiplayer.race.youGaveUp'];

const RESULTS: ReadonlyArray<readonly [string, (page: Page) => Promise<void>]> = [
  [SOLO, async (page) => {
    await openGrid(page);
    await page.evaluate(({ id, all }) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${id}`, JSON.stringify({ e: all.flatMap(({ row, col, letter }) => [row, col, letter]), k: all.flatMap(({ row, col }) => [row, col]), s: 60 })), { id: GRID_ID, all: ANSWERS });
    await page.goto('/');
    await settled(page);
    await page.getByRole('main').locator('a[href="/play"]').first().click();
  }],
  [TOGETHER, async (page) => {
    await hearSocket(page);
    await startMultiplayerGame(page, { stopBeforeStart: true });
    await scrollDown(page);
    await page.getByRole('button', { name: /^(Jouer|Lancer la partie)$/ }).click();
    await expect(inHand(page)).toBeVisible();
    await page.evaluate(() => {
      Object.assign(__gameWsTest__.getLobby(location.pathname.split('/').pop()!), { state: 'COMPLETED' });
      (window as unknown as { __socket__: WebSocket }).__socket__.dispatchEvent(new MessageEvent('message', { data: JSON.stringify({ type: 'gameSolved', durationMs: 60_000, finalEntries: [] }) }));
    });
  }],
  [RACE, async (page) => {
    await startRace(page, 2);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    await page.getByRole('button', { name: /^Options de la (course|grille)$/ }).click();
    await page.getByRole('button', { name: /^Abandonner la course/ }).click();
    await page.getByRole('button', { name: 'Abandonner', exact: true }).click();
  }],
];

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
/** How far the page that holds the title has scrolled, once moved to `height` if given. */
const scrolled = (page: Page, name: string, height?: number) => heading(page, name).evaluate((title, to) => {
  let up = title.parentElement!;
  while (getComputedStyle(up).overflowY !== 'auto') up = up.parentElement!;
  if (to !== undefined) up.scrollTop = to;
  return up.scrollTop;
}, height);
const scrollDown = (page: Page) => page.getByRole('main').evaluate((main) => { main.scrollTop = main.scrollHeight; });

for (const [device, use] of [['a phone', PHONE], ['a phone on its side', { ...PHONE, viewport: { width: 844, height: 390 } }], ['a computer', { viewport: { width: 1280, height: 600 } }]] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);
    for (const [name, finish] of RESULTS) {
      test(`« ${name} » opens at its top, and Back finds it where it was left`, async ({ page }) => {
        await finish(page);
        await expect(heading(page, name)).toBeVisible();
        await settled(page);
        expect(await scrolled(page, name)).toBe(0);

        // A height is kept once the address has settled.
        await page.waitForLoadState('networkidle');
        const left = await scrolled(page, name, 40);
        await settled(page);
        // A real click may scroll the page first, to reach a button that floats over it.
        await page.getByRole('link', { name: 'Retour' }).last().dispatchEvent('click');
        await expect(heading(page, name)).toHaveCount(0);
        await page.waitForLoadState('networkidle');
        await settled(page);
        await page.goForward();
        await expect(heading(page, name)).toBeVisible();
        await expect.poll(() => scrolled(page, name)).toBe(left);
      });
    }
  });
}

test.describe('on small phones', () => {
  test.use(PHONE);
  for (const [name, finish] of RESULTS) {
    test(`« ${name} » has one sun, in its card, and a title clear of the way back, twice as large included`, async ({ page }) => {
      await finish(page);
      await expect(heading(page, name)).toBeVisible();
      for (const size of [1, 2]) {
        await heading(page, name).evaluate((title, by) => { title.style.fontSize = `${33 * by}px`; }, size);
        for (const sky of ['matin', 'apresMidi', 'soir']) {
          await page.evaluate((ambiance) => { document.documentElement.dataset.ambiance = ambiance; }, sky);
          for (const width of [320, 360, 390]) {
            await page.setViewportSize({ width, height: 664 });
            await settled(page);
            await expect(page.locator('[data-sky-body]:visible')).toHaveCount(0);
            const title = (await heading(page, name).boundingBox())!;
            const back = (await page.getByRole('link', { name: 'Retour' }).last().boundingBox())!;
            expect(title.y, `${sky}, ${width}, ×${size}`).toBeGreaterThanOrEqual(back.y + back.height);
          }
        }
      }
    });
  }
});

test.describe('without a host any more', () => {
  test.use({ ...PHONE, viewport: { width: 390, height: 844 } });
  for (const [name, finish] of RESULTS.slice(1)) {
    test(`« ${name} » says why it can be taken over beside the button, at once`, async ({ page }) => {
      await finish(page);
      await expect(heading(page, name)).toBeVisible();
      await page.evaluate(() => __gameWsTest__.hostLeaves(location.pathname.split('/').pop()!));
      const why = page.getByRole('heading', { name: 'Cette partie n’a plus d’hôte' });
      const claim = page.getByRole('button', { name: 'Reprendre la partie' });
      await expect(why).toBeInViewport({ ratio: 1 });
      await expect(claim).toBeInViewport({ ratio: 1 });
      expect(await scrolled(page, name)).toBe(0);
      const [reason, button] = [(await why.boundingBox())!, (await claim.boundingBox())!];
      expect(button.y - reason.y - reason.height).toBeLessThan(20);
    });
  }
});

test('the week of a finished grid stays in its card, each day 44 px wide', async ({ page }) => {
  await RESULTS[0][1](page);
  await expect(heading(page, SOLO)).toBeVisible();
  const days = page.locator('section:has(> h2)', { hasText: fr['home.week.title'] }).last().getByRole('listitem');
  for (const width of [320, 343, 344, 359, 360, 375, 390]) {
    await page.setViewportSize({ width, height: 664 });
    await settled(page);
    const { card, places } = await days.evaluateAll((all) => ({ card: all[0].closest('section')!.getBoundingClientRect().toJSON(), places: all.map((day) => day.lastElementChild!.getBoundingClientRect().toJSON()) }));
    expect(places).toHaveLength(7);
    expect(Math.min(...places.map((day) => day.width)), `${width}`).toBeGreaterThanOrEqual(44);
    expect(places[0].left, `${width}`).toBeGreaterThanOrEqual(card.left);
    expect(places[6].right, `${width}`).toBeLessThanOrEqual(card.right);
    expect(card.left).toBeGreaterThanOrEqual(0);
    expect(card.right).toBeLessThanOrEqual(width);
  }
});
