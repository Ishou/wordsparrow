// Without « Rejoins un ami » beside it, the card to play together asks before it creates; with it, it creates (ADR-0129, Words).
import { expect, test, type Page } from '@playwright/test';

import type { components } from '../src/infrastructure/api/game/types';
import { answerNow, answerWith, PLAYER, signedIn, type Answer } from './lib/api';
import { PHONE, settled } from './lib/play';

const SESSION = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c';
const OWNED: components['schemas']['Lobby'] = {
  id: '7Hk2pQrS', ownerSessionId: SESSION, state: 'IN_PROGRESS', gridConfig: { width: 7, height: 7 }, code: 'A2B3C4', game: null, ownerless: false,
  players: [{ playerId: PLAYER.userId, sessionId: SESSION, pseudonym: PLAYER.displayName, joinedAt: '2026-06-27T15:30:00Z' }],
};
const create = (answer: Omit<Answer, 'path' | 'method'>): Answer => ({ method: 'post', path: '/v1/lobbies', ...answer });
const card = (page: Page) => page.getByRole('main').getByRole('button', { name: /^(Joue à plusieurs|Crée une partie)$/ });
const choices = (page: Page) => page.getByRole('dialog', { name: /à plusieurs/i });
const newGame = (page: Page) => page.getByRole('button', { name: /Crée une partie/ });

async function startAtHome(page: Page, answers: ReadonlyArray<Answer>): Promise<() => number> {
  let created = 0;
  page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/v1/lobbies') created += 1; });
  await answerWith(page, answers);
  // A page before the home: Back must be able to leave it.
  await page.goto('/aide');
  await page.goto('/');
  await settled(page);
  return () => created;
}

async function openChoices(page: Page, answers: ReadonlyArray<Answer>): Promise<() => number> {
  const created = await startAtHome(page, answers);
  await card(page).click();
  await expect(choices(page)).toBeVisible();
  // Until a press can no longer be the second tap of the one that opened it.
  await page.waitForTimeout(450);
  return created;
}

/** The home is the page before, once: one Back finds it, the next one leaves it. */
async function backFindsHomeOnce(page: Page): Promise<void> {
  await page.goBack();
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(card(page)).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/aide$/);
}

for (const [device, use] of Object.entries({ phone: PHONE, 'narrow window': { viewport: { width: 1023, height: 900 } } })) {
  test.describe(`playing together, on a ${device}`, () => {
    test.use(use);

    test('a player with a code joins, and nothing is created', async ({ page }) => {
      const created = await openChoices(page, signedIn());
      await page.getByRole('link', { name: /Rejoins un ami/ }).click();
      await expect(page).toHaveURL(/\/join$/);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      expect(created()).toBe(0);
      await backFindsHomeOnce(page);
    });

    test('Back closes the choices, and stays on the home at the height it was', async ({ page }) => {
      await openChoices(page, signedIn());
      const height = await page.locator('#main-content').evaluate((main) => main.scrollTop);
      await page.goBack();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(page).toHaveURL(/:\d+\/$/);
      expect(await page.locator('#main-content').evaluate((main) => main.scrollTop)).toBe(height);
      await page.goBack();
      await expect(page).toHaveURL(/\/aide$/);
    });

    test('Escape closes the choices and gives the focus back to the card', async ({ page }) => {
      await openChoices(page, signedIn());
      await expect(newGame(page)).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('link', { name: /Rejoins un ami/ })).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(card(page)).toBeFocused();
    });

    test('a game is created once, without moving the choices while it waits', async ({ page }) => {
      const created = await openChoices(page, [...signedIn(), create({ lateMs: 700 })]);
      const before = await choices(page).boundingBox();
      await newGame(page).dblclick();
      const busy = page.getByRole('button', { name: /Création…/ });
      await expect(busy).toHaveAttribute('aria-busy', 'true');
      expect(await choices(page).boundingBox()).toEqual(before);
      await page.waitForURL(/\/lobby\//);
      expect(created()).toBe(1);
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await backFindsHomeOnce(page);
    });

    test('a game already under way is shown in place of the choices', async ({ page }) => {
      await openChoices(page, [...signedIn(), create({ body: OWNED })]);
      await newGame(page).click();
      const owned = page.getByRole('dialog', { name: 'Tu as déjà une partie en cours' });
      await expect(owned).toBeVisible();
      await expect(page.getByRole('dialog')).toHaveCount(1);
      expect(await owned.evaluate((sheet) => sheet.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(card(page)).toBeFocused();
    });

    test('a failure is said in the sheet, which stays open', async ({ page }) => {
      await openChoices(page, [...signedIn(), create({ status: 503 })]);
      await newGame(page).click();
      await expect(choices(page).getByRole('alert')).toHaveText('Impossible de créer la partie. Réessaie.');
      await expect(newGame(page)).toBeFocused();
    });

    test('a double tap on the card only opens the choices, wherever they come up', async ({ page }) => {
      const created = await startAtHome(page, signedIn());
      await card(page).scrollIntoViewIfNeeded();
      const { x, y, width, height } = (await card(page).boundingBox())!;
      const at = [x + width / 2, y + height / 2] as const;
      const tap = () => (device === 'phone' ? page.touchscreen.tap(...at) : page.mouse.click(...at));
      // The two taps come at the same instant for the page, however busy the machine.
      await page.evaluate(() => { const now = performance.now(); performance.now = () => now; });
      await tap();
      await page.waitForTimeout(250);
      await tap();
      await page.waitForTimeout(500);
      await expect(choices(page)).toBeVisible();
      await expect(page).toHaveURL(/:\d+\/$/);
      expect(created()).toBe(0);
    });

    test('Enter held on the card only opens the choices', async ({ page }) => {
      const created = await startAtHome(page, signedIn());
      await card(page).focus();
      await page.keyboard.down('Enter');
      await expect(newGame(page)).toBeFocused();
      for (let i = 0; i < 20; i += 1) { await page.keyboard.down('Enter'); await page.waitForTimeout(30); }
      await page.keyboard.up('Enter');
      await expect(choices(page)).toBeVisible();
      expect(created()).toBe(0);
      await page.keyboard.press('Enter');
      await page.waitForURL(/\/lobby\//);
      expect(created()).toBe(1);
    });

    test('joining waits for the answer to a creation', async ({ page }) => {
      await openChoices(page, [...signedIn(), create({ pending: true })]);
      await newGame(page).click();
      const join = page.getByRole('link', { name: /Rejoins un ami/ });
      await expect(join).toHaveAttribute('aria-disabled', 'true');
      await join.click({ force: true });
      await expect(page).toHaveURL(/:\d+\/$/);
      await expect(choices(page)).toBeVisible();
    });

    for (const way of ['Escape', 'Back']) {
      test(`${way} leaves a creation that gets no answer`, async ({ page }) => {
        await openChoices(page, [...signedIn(), create({ pending: true })]);
        await newGame(page).click();
        await expect(page.getByRole('button', { name: /Création…/ })).toBeVisible();
        await (way === 'Back' ? page.goBack() : page.keyboard.press('Escape'));
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await card(page).click();
        await expect(newGame(page)).toBeEnabled();
      });
    }
  });
}

test.describe('creating from the card, on a computer', () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test('one game is created, without moving the card while it waits', async ({ page }) => {
    const created = await startAtHome(page, [...signedIn(), create({ lateMs: 700 })]);
    await expect(card(page)).toHaveAccessibleName('Crée une partie');
    await card(page).scrollIntoViewIfNeeded();
    const place = await card(page).boundingBox();
    await card(page).dblclick();
    const busy = page.getByRole('button', { name: 'Création…' });
    await expect(busy).toHaveAttribute('aria-busy', 'true');
    await expect(busy).toBeFocused();
    expect(await busy.boundingBox()).toEqual(place);
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.waitForURL(/\/lobby\//);
    expect(created()).toBe(1);
    await backFindsHomeOnce(page);
  });

  test('Enter held on the card creates one game', async ({ page }) => {
    const created = await startAtHome(page, [...signedIn(), create({ lateMs: 700 })]);
    await card(page).focus();
    for (let i = 0; i < 15; i += 1) { await page.keyboard.down('Enter'); await page.waitForTimeout(30); }
    await page.keyboard.up('Enter');
    await page.waitForURL(/\/lobby\//);
    expect(created()).toBe(1);
  });

  test('a failure is said, and the next press tries again', async ({ page }) => {
    const created = await startAtHome(page, [...signedIn(), create({ status: 503 })]);
    await card(page).press('Enter');
    await expect(page.getByRole('alert')).toContainText('Impossible de créer la partie. Réessaie.');
    await expect(card(page)).toBeFocused();
    await answerNow(page, [create({ body: { ...OWNED, state: 'WAITING' } })]);
    await card(page).press('Enter');
    await page.waitForURL(/\/lobby\//);
    expect(created()).toBe(2);
  });

  for (const [what, answer, name] of [
    ['a game already under way is shown', create({ body: OWNED }), 'Tu as déjà une partie en cours'],
    ['a session that has ended leads to sign in', create({ status: 401, body: { type: 'about:blank', title: 'unauthenticated', status: 401 } }), 'Connecte-toi pour créer une partie'],
  ] as const) {
    test(`${what}, and Escape gives the focus back to the card`, async ({ page }) => {
      await startAtHome(page, [...signedIn(), answer]);
      await card(page).press('Enter');
      const sheet = page.getByRole('dialog', { name });
      await expect(sheet).toBeVisible();
      await expect.poll(() => sheet.evaluate((it) => it.contains(document.activeElement))).toBe(true);
      await page.keyboard.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await expect(card(page)).toBeFocused();
    });
  }

  test('on the page of the games, Escape gives the focus back to the button', async ({ page }) => {
    await answerWith(page, [...signedIn(), create({ body: OWNED })]);
    await page.goto('/grilles/multijoueur');
    await settled(page);
    const add = page.getByRole('button', { name: /Nouvelle partie/ });
    await add.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Tu as déjà une partie en cours' })).toBeVisible();
    await page.waitForTimeout(300);
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(add).toBeFocused();
  });

  for (const [what, status, inSheet] of [['not given up', 503, true], ['given up, but no new one created', 200, false]] as const) {
    test(`a failure is said where it can be read when the old game is ${what}`, async ({ page }) => {
      await startAtHome(page, [...signedIn(), create({ body: OWNED, then: [create({ status: 503 })] }), { method: 'delete', path: '/v1/lobbies/:id/ownership', status, body: OWNED }]);
      await card(page).press('Enter');
      const sheet = page.getByRole('dialog', { name: 'Tu as déjà une partie en cours' });
      const another = sheet.getByRole('button', { name: /en créer une autre/ });
      await another.click();
      const said = 'Impossible de créer la partie. Réessaie.';
      if (inSheet) {
        await expect(sheet.getByRole('alert')).toHaveText(said);
        await expect(another).toBeFocused();
      } else {
        await expect(page.getByRole('alert')).toContainText(said);
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await expect(card(page)).toBeFocused();
      }
    });
  }

  for (const width of [1023, 1024]) {
    test(`the card says what it does once the window is ${width} px wide`, async ({ page }) => {
      const created = await startAtHome(page, [...signedIn(), create({ lateMs: 700 })]);
      await page.setViewportSize({ width: width === 1024 ? 1023 : 1024, height: 900 });
      await page.setViewportSize({ width, height: 900 });
      const wide = width === 1024;
      await expect(card(page)).toHaveAccessibleName(wide ? 'Crée une partie' : 'Joue à plusieurs');
      await expect(page.getByRole('main').getByRole('link', { name: 'Rejoins un ami' })).toHaveCount(wide ? 1 : 0);
      await card(page).click();
      if (wide) await page.waitForURL(/\/lobby\//);
      else await expect(choices(page)).toBeVisible();
      expect(created()).toBe(wide ? 1 : 0);
    });
  }
});
