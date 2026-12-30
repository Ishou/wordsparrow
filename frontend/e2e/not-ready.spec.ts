// What cannot be pressed yet keeps words one can read, and does not look like what can.
import { expect, test, type Locator, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { answerWith, GUEST, signedIn } from './lib/api';
import { choose, looks } from './lib/display';
import { PHONE, settled, tapCell, wordStart } from './lib/play';

test.use(PHONE);

const erase = async (page: Page) => {
  await page.getByRole('button', { name: 'Effacer mes données' }).click();
  await settled(page);
};
const WAITING = [
  ['/creer', 'Créer ma grille', async (page: Page) => {
    for (const word of ['LEA', 'JUDO', 'DRAGON']) {
      await page.getByLabel('Ton mot').fill(word);
      await page.getByLabel('Sa définition').fill(`Pour ${word}`);
      await page.getByRole('button', { name: 'Ajouter ce mot' }).click();
    }
  }],
  ['/join', 'Rejoindre la partie', (page: Page) => page.locator('main input').first().fill('ABCDEF')],
  ['/connexion', 'Recevoir le code', (page: Page) => page.getByRole('textbox').fill('a@example.org')],
  ['/compte', 'Effacer définitivement', (page: Page) => page.getByRole('dialog').getByRole('textbox').fill(PERSONAS.subscriber.pseudonym)],
] as const;

const opacity = (button: Locator) => button.evaluate((el) => { let all = 1; for (let at: Element | null = el; at; at = at.parentElement) all *= Number(getComputedStyle(at).opacity); return all; });

for (const theme of ['apresMidi', 'nuit']) {
  for (const strong of [false, true]) {
    for (const [path, name, makeReady] of WAITING) {
      test(`${path}, ${theme}${strong ? ', strong contrast' : ''}`, async ({ page }) => {
        await become(page, PERSONAS[path === '/connexion' ? 'visitor' : 'subscriber'], theme);
        if (strong) await choose(page, 'strongContrast');
        await page.goto(path);
        await settled(page);
        if (path === '/compte') await erase(page);
        const button = page.getByRole('button', { name });
        await button.evaluate((el) => el.setAttribute('data-watched', ''));
        const look = () => looks(page, '[data-watched]');
        const waiting = await look();
        expect(waiting.textOnGround).toBeGreaterThan(strong ? 7 : 4.5);
        expect(await opacity(button)).toBe(1);
        await makeReady(page);
        await expect(button).toBeEnabled();
        await settled(page);
        const ready = await look();
        expect(ready.ground).not.toBe(waiting.ground);
        expect(ready.textOnGround).toBeGreaterThan(4.5);
      });
    }
  }
}

for (const theme of ['apresMidi', 'nuit']) {
  test(`a quiet button and a line of a card stay quiet, ${theme}`, async ({ page }) => {
    await become(page, PERSONAS.subscriber, theme);
    await page.goto('/compte');
    await settled(page);
    await erase(page);
    // None is on screen by itself: a quiet button waits for a grid, a line for the network of a race.
    const held = await page.evaluate(() => [...document.querySelectorAll<HTMLButtonElement>('li > button, [role=dialog] button')].filter((el) => /Annuler|déconnecter/i.test(el.textContent!)).map((el) => {
      const ground = () => getComputedStyle(el).backgroundColor;
      const before = ground();
      el.disabled = true;
      return { words: el.textContent, kept: ground() === before, faded: getComputedStyle(el).opacity };
    }));
    expect(held.length).toBeGreaterThanOrEqual(2);
    for (const { words, kept, faded } of held) expect({ words, kept, faded }).toEqual({ words, kept: true, faded: '1' });
  });
}

test('with forced colours, the ink tells what is not ready', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await become(page, PERSONAS.subscriber, 'apresMidi');
  await page.goto('/creer');
  await settled(page);
  const button = page.getByRole('button', { name: 'Créer ma grille' });
  const ink = () => button.evaluate((el) => getComputedStyle(el).color);
  const waiting = await ink();
  await WAITING[0][2](page);
  await expect(button).toBeEnabled();
  await expect.poll(ink).not.toBe(waiting);
});

const REQUESTS = [
  ['/connexion', 'Recevoir le code', { method: 'post', path: '/v1/auth/email/start', pending: true }, (page: Page) => page.getByRole('textbox').fill('a@example.org')],
  ['/a-plusieurs', 'Créer une partie', { method: 'post', path: '/v1/lobbies', pending: true }, async () => {}],
  ['/reglages', 'Enregistrer', { method: 'patch', path: '/v1/users/me', pending: true }, async (page: Page) => { await page.getByRole('button', { name: 'Modifier le pseudo' }).click(); await page.getByRole('textbox').fill('Merle'); }],
  ['/compte', 'Effacer définitivement', { method: 'delete', path: '/v1/users/me', pending: true }, async (page: Page) => { await erase(page); await page.getByRole('dialog').getByRole('textbox').fill('Mésange 12'); }],
  ['/play', 'Vérifier', { method: 'post', path: '/v1/puzzles/:puzzleId/verify', pending: true }, async (page: Page) => { await tapCell(wordStart(page)); await page.keyboard.press('E'); }],
  ['/play?date=2026-05-04', 'Une lettre', { path: '/v1/puzzles/daily/solution', pending: true }, async (page: Page) => { await tapCell(wordStart(page)); await page.getByRole('button', { name: 'Révéler', exact: true }).click(); }],
] as const;

test.describe('a request changes no colour', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  for (const theme of ['apresMidi', 'nuit']) {
    for (const [path, name, held, prepare] of REQUESTS) {
      test(`${name}, ${theme}`, async ({ page }) => {
        await page.addInitScript((to) => localStorage.setItem('wordsparrow.theme', to), theme);
        await answerWith(page, [...(path === '/connexion' ? GUEST : signedIn()), held]);
        await page.goto(path);
        await settled(page);
        await prepare(page);
        const pressed = page.getByRole('button', { name });
        // The pointer stays on the button, whose veil must not go either.
        await pressed.hover();
        await settled(page);
        await pressed.evaluate((el) => {
          const w = window as unknown as { __seen__: Set<string>; __veil__: () => string };
          const all = [...(el.closest('[role=dialog]') ?? document.querySelector('main')!).querySelectorAll('button, a, input')];
          const seen = (w.__seen__ = new Set<string>());
          w.__veil__ = () => getComputedStyle(el, '::after').backgroundColor;
          const look = () => {
            seen.add(JSON.stringify(all.map((one) => { const { color, backgroundColor, opacity, boxShadow } = getComputedStyle(one); return [color, backgroundColor, opacity, one.matches('input') || boxShadow]; })));
            requestAnimationFrame(look);
          };
          look();
        });
        const veil = () => page.evaluate(() => (window as unknown as { __veil__: () => string }).__veil__());
        const before = await veil();
        await pressed.click();
        await expect(page.locator('button[aria-busy="true"]').first()).toBeVisible();
        await page.waitForTimeout(500);
        expect(await page.evaluate(() => [...(window as unknown as { __seen__: Set<string> }).__seen__])).toHaveLength(1);
        expect(await veil()).toBe(before);
      });
    }
  }
});
