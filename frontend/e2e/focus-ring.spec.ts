import { expect, test, type Locator, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { atNight } from './lib/display';
import { openGrid, PHONE, settled } from './lib/play';

const GAME = {
  id: '7Hk2pQrS', code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 11, height: 11 }, playerCount: 2, connectedCount: 0, lastActivityAt: '2026-05-10T18:00:00Z',
  progress: { solvedCells: 12, totalCells: 50 }, ownerless: false, owned: false, players: [{ pseudonym: 'Mésange 12', self: true }, { pseudonym: 'Léa', self: false }],
};

async function reach(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 40; i++) {
    await page.keyboard.press('Tab');
    if (await target.evaluate((el) => el === document.activeElement || (el.matches('label') && el.contains(document.activeElement)))) return;
  }
  throw new Error(`Tab never reaches ${target}`);
}

/** The ring as drawn, the shape that lights up under the pointer, and what the button holds. */
const drawn = (target: Locator) => target.evaluate((el) => {
  const [own, veil, box] = [getComputedStyle(el), getComputedStyle(el, '::after'), el.getBoundingClientRect()];
  const [left, top] = [box.left + el.clientLeft + parseFloat(veil.left), box.top + el.clientTop + parseFloat(veil.top)];
  const room = parseFloat(veil.outlineOffset);
  const reach = room + parseFloat(veil.outlineWidth);
  const button = { left, top, right: left + parseFloat(veil.width), bottom: top + parseFloat(veil.height) };
  const ring = { left: left - reach, top: top - reach, right: button.right + reach, bottom: button.bottom + reach };
  const inside = [...el.querySelectorAll('span, svg')].map((part) => part.getBoundingClientRect()).filter(({ width }) => width > 1);
  let view = { left: 0, top: 0, right: innerWidth, bottom: innerHeight };
  for (let up = el.parentElement; up; up = up.parentElement) {
    if (getComputedStyle(up).overflow === 'visible') continue;
    const edge = up.getBoundingClientRect();
    view = { left: Math.max(view.left, edge.left), top: Math.max(view.top, edge.top), right: Math.min(view.right, edge.right), bottom: Math.min(view.bottom, edge.bottom) };
  }
  return {
    button,
    onElement: own.outlineStyle,
    onVeil: `${veil.outlineStyle} ${veil.outlineWidth}`,
    clear: inside.every((part) => part.left >= button.left - room && part.right <= button.right + room && part.top >= button.top - room && part.bottom <= button.bottom + room),
    whole: ring.left >= view.left && ring.top >= view.top && ring.right <= view.right && ring.bottom <= view.bottom,
  };
});

async function expectRing(page: Page, target: Locator): Promise<void> {
  await reach(page, target);
  expect(await drawn(target)).toMatchObject({ onElement: 'none', onVeil: 'solid 3px', clear: true, whole: true });
}

for (const [screen, use] of [['computer', {}], ['phone', PHONE]] as const) {
  test.describe(`on a ${screen}`, () => {
    test.use(use);

    test('goes around each line of a card, never across its icon', async ({ page }) => {
      await answerWith(page, signedIn());
      await page.goto('/reglages');
      await settled(page);
      const main = page.getByRole('main');
      for (const line of [main.locator('label', { hasText: 'Sons' }), main.locator('label', { hasText: 'Réduire les animations' }), main.getByRole('link', { name: /^Abonnement/ }), main.getByRole('link', { name: /^À propos/ })]) await expectRing(page, line);
    });

    test('is the outline of a card that holds a single line', async ({ page }) => {
      await answerWith(page, GUEST);
      await page.goto('/reglages');
      await settled(page);
      const line = page.getByRole('main').getByRole('link', { name: /^Abonnement/ });
      await expectRing(page, line);
      const card = await line.locator('xpath=ancestor::ul').evaluate((el) => { const { left, top, right, bottom } = el.getBoundingClientRect(); return { left, top, right, bottom }; });
      const { button } = await drawn(line);
      for (const side of ['left', 'top', 'right', 'bottom'] as const) expect(button[side]).toBeCloseTo(card[side], 0);
    });

    test('goes around a shared game, clear of the button beside it', async ({ page }) => {
      await answerWith(page, [...signedIn(), { path: '/v1/users/me/lobbies', body: [GAME] }]);
      await page.goto('/grilles/en-cours');
      const game = page.getByRole('link', { name: /Léa/ });
      await expect(game).toBeVisible();
      await settled(page);
      await expectRing(page, game);
      const menu = (await game.locator('xpath=following-sibling::button').boundingBox())!;
      expect((await drawn(game)).button.right).toBeLessThanOrEqual(menu.x);
    });
  });
}

for (const night of [false, true]) {
  test(`stands out from the ground beside the clue of a narrow window, by ${night ? 'night' : 'day'}`, async ({ page }) => {
    await page.setViewportSize({ width: 640, height: 600 });
    if (night) await atNight(page);
    await openGrid(page);
    const button = page.getByRole('button', { name: /^Voir (toute la grille|la grille de près)$/ });
    // From a letter, Tab goes to the next word.
    await page.getByRole('button', { name: /^Définition suivante/ }).focus();
    await expectRing(page, button);
    const [ring, ground] = await button.evaluate((el) => {
      let under = el.parentElement!;
      while (/, 0\)$/.test(getComputedStyle(under).backgroundColor)) under = under.parentElement!;
      const light = (colour: string) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => { const v = Number(colour.match(/[\d.]+/g)![i]) / 255; return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
      return [light(getComputedStyle(el, '::after').outlineColor), light(getComputedStyle(under).backgroundColor)].sort((a, b) => b - a) as [number, number];
    });
    expect((ring + 0.05) / (ground + 0.05)).toBeGreaterThan(3);
  });
}

test('stays inside the menu of the phone', async ({ browser }) => {
  const page = await (await browser.newContext(PHONE)).newPage();
  await openGrid(page);
  await page.getByRole('button', { name: 'Options de la grille' }).click();
  await settled(page);
  await expectRing(page, page.getByRole('dialog').getByRole('link', { name: 'Comment on joue' }));
  await page.context().close();
});

test('keeps the veil of the pointer, and leaves nothing behind when the focus goes', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.goto('/reglages');
  await settled(page);
  const line = page.getByRole('main').getByRole('link', { name: /^Aide/ });
  const ground = () => line.evaluate((el) => getComputedStyle(el, '::after').backgroundColor);
  await reach(page, line);
  const still = await ground();
  await line.evaluate((el: HTMLElement) => el.blur());
  expect(await ground()).toBe(still);
  await reach(page, line);
  await line.hover();
  await expect.poll(ground).toMatch(/0\.08\)$/);
  expect((await drawn(line)).onVeil).toBe('solid 3px');
});

test('shows in high contrast', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await answerWith(page, GUEST);
  await page.goto('/reglages');
  await settled(page);
  const line = page.getByRole('main').getByRole('link', { name: /^Aide/ });
  await expectRing(page, line);
  expect(await line.evaluate((el) => getComputedStyle(el, '::after').outlineColor)).not.toBe(await line.evaluate(() => getComputedStyle(document.body).backgroundColor));
});
