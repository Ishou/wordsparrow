// What a player aims at keeps its place on the home, however late the answers come (ADR-0129 §5).
import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { answerNow, answerWith, PLAYER, signedIn } from './lib/api';
import { settled } from './lib/play';

const GAMES = PERSONAS.subscriber.games!;
const LATE = 1500;

async function gamesCome(page: Page, meanwhile?: () => Promise<void>): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Reprends' })).toBeVisible();
  await meanwhile?.();
  await expect(page.locator('main a[href^="/lobby/"], main button:has-text("Partie")').first()).toBeAttached();
}

/** Every link and button that changed place once it was on screen, until what is awaited has arrived. */
async function movedWhileLoading(page: Page, arrived: () => Promise<void>): Promise<ReadonlyArray<string>> {
  await page.addInitScript(() => {
    const first = new Map<Element, { readonly top: number; readonly left: number; readonly right: number }>();
    const moved = new Set<string>();
    Object.assign(window, { __moved: moved, __watched: first });
    const look = () => {
      // A fake clock runs frames before the styles are in, when nothing is painted yet.
      const styled = [...document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')].every(({ sheet }) => sheet);
      // Until its font is in, the text is laid out but not painted.
      if (styled && document.querySelector('main h2') && document.fonts.check('16px "Nunito Variable"')) {
        for (const el of document.querySelectorAll('main a[href], main button')) {
          const { top, left, right, width } = el.getBoundingClientRect();
          if (width === 0 || top >= innerHeight || left >= innerWidth) continue;
          const was = first.get(el) ?? { top, left, right };
          first.set(el, was);
          // The way to the account grows to the left with the player's name.
          if (Math.abs(top - was.top) > 1 || (Math.abs(left - was.left) > 1 && Math.abs(right - was.right) > 1)) moved.add(`${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim()} ${Math.round(left - was.left)},${Math.round(top - was.top)}`);
        }
      }
      requestAnimationFrame(look);
    };
    look();
  });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Cette semaine' })).toBeVisible();
  await settled(page);
  await arrived();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settled(page);
  expect(await page.evaluate(() => (window as unknown as { __watched: Map<Element, unknown> }).__watched.size)).toBeGreaterThan(5);
  return page.evaluate(() => [...(window as unknown as { __moved: Set<string> }).__moved]);
}

const VISITS = { 'games nobody expected': 0, 'more games than last time': 1, 'fewer games than last time': 9 };

for (const [device, viewport] of Object.entries({ phone: { width: 390, height: 844 }, computer: { width: 1280, height: 900 } })) {
  test.describe(`the home on a ${device}`, () => {
    test.use({ viewport });

    for (const [visit, count] of Object.entries(VISITS)) test(`keeps its links in place with ${visit}`, async ({ page }) => {
      await page.addInitScript(([name, kept]) => {
        localStorage.setItem('wordsparrow.signedInAs', name);
        localStorage.setItem('wordsparrow.home', JSON.stringify({ games: kept }));
      }, [PLAYER.displayName, { count }] as const);
      await answerWith(page, [...signedIn(), { path: '/v1/users/me/lobbies', body: GAMES, lateMs: LATE }]);
      expect(await movedWhileLoading(page, () => gamesCome(page))).toEqual([]);
    });
  });
}

for (const width of [390, 1280]) test(`the games come back by themselves after the server was away, and move nothing, ${width} px`, async ({ page }) => {
  const path = '/v1/users/me/lobbies';
  await page.setViewportSize({ width, height: 1400 });
  await page.clock.install();
  await page.addInitScript((name) => {
    localStorage.setItem('wordsparrow.signedInAs', name);
    localStorage.setItem('wordsparrow.home', JSON.stringify({ games: { count: 2 } }));
  }, PLAYER.displayName);
  await answerWith(page, [...signedIn(), { path, status: 503 }]);
  const message = page.getByText('Impossible de charger tes parties.');
  const list = page.locator('section', { has: page.getByRole('heading', { name: 'Reprends' }) });
  const height = async () => Math.round((await list.boundingBox())!.height);
  expect(await movedWhileLoading(page, () => gamesCome(page, async () => {
    const before = await height();
    await page.clock.fastForward(3_500);
    await expect(list.getByText('Chargement des parties')).toBeAttached();
    expect(await height()).toBe(before);
    await page.clock.fastForward(46_000);
    await expect(message).toBeVisible();
    expect(await height()).toBe(before);
    await page.getByRole('button', { name: 'Réessayer' }).focus();
    await answerNow(page, [{ path, body: GAMES }]);
    await page.clock.fastForward(46_000);
    await expect(message).toBeHidden();
    await expect(page.getByRole('heading', { name: 'Reprends' })).toBeFocused();
    expect(await height()).toBe(before);
  }))).toEqual([]);
});

test('« Voir les N » waits where it will stand on a computer, and nowhere on a first visit', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await become(page, { ...PERSONAS.subscriber, past: Array.from({ length: 20 }, () => 40) }, 'apresMidi');
  await page.addInitScript(() => {
    const send = window.fetch;
    const answer = new Promise<void>((give) => Object.assign(window, { __answerGames: give }));
    window.fetch = async (input, init) => {
      if ((input instanceof Request ? input.url : String(input)).endsWith('/lobbies')) await answer;
      return send(input, init);
    };
  });
  const links = page.locator('[data-resume] a[href="/grilles/en-cours"]:visible');
  const places = () => links.evaluateAll((all) => all.map((link) => { const { right, bottom } = link.getBoundingClientRect(); return [Math.round(right), Math.round(bottom)]; }));
  const answered = async () => {
    await page.evaluate(() => (window as unknown as { __answerGames: () => void }).__answerGames());
    await expect(links).toHaveText(/\d+/);
    return places();
  };
  await page.goto('/');
  await expect(page.locator('[data-resume] [aria-busy="true"]')).toBeVisible();
  expect(await places()).toEqual([]);
  const last = await answered();
  await page.reload();
  await expect(page.locator('[data-resume] [aria-busy="true"]')).toBeVisible();
  const waiting = await places();
  expect(waiting).toEqual(last);
  expect(await answered()).toEqual(waiting);
});

test('the page of all games says that they could not be loaded, and shows them once they can be', async ({ page }) => {
  const path = '/v1/users/me/lobbies';
  await page.clock.install();
  await answerWith(page, [...signedIn(), { path, status: 503 }]);
  // The prerendered page already shows its title and its placeholder; the wait only starts with the app.
  const asked = page.waitForRequest((request) => request.url().endsWith(path));
  await page.goto('/grilles/en-cours');
  await asked;
  await page.clock.fastForward(46_000);
  await expect(page.getByText('Impossible de charger tes parties.')).toBeVisible();
  await page.getByRole('button', { name: 'Réessayer' }).click();
  await expect(page.getByRole('heading', { name: 'Reprends' })).toBeFocused();
  await answerNow(page, [{ path, body: GAMES }]);
  await page.clock.fastForward(46_000);
  await expect(page.locator('main a[href^="/lobby/"]').first()).toBeVisible();
});

for (const outcome of ['fail', 'come after the home stopped waiting']) {
  test(`a guest’s week and account keep their place when the grids ${outcome}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 1100 });
    await become(page, { access: 'guest', past: [0, 40] }, 'apresMidi');
    await page.addInitScript(() => {
      const send = window.fetch;
      const answer = new Promise<boolean>((give) => Object.assign(window, { __answerGrids: give }));
      window.fetch = async (input, init) => {
        const asked = input instanceof Request ? input.url : String(input);
        return !asked.includes('/puzzles/daily/list') || (await answer) ? send(input, init) : new Response('{}', { status: 500 });
      };
    });
    const answerGrids = (well: boolean) => page.evaluate((given) => (window as unknown as { __answerGrids: (well: boolean) => void }).__answerGrids(given), well);
    const grids = page.locator('[data-resume] li a');
    const account = page.getByRole('button', { name: /^Garde tes grilles/ });
    const week = page.locator('section', { has: page.getByRole('heading', { name: 'Cette semaine' }) });
    expect(await movedWhileLoading(page, async () => {
      const boxes = async () => [await account.boundingBox(), await week.boundingBox()];
      const waiting = await boxes();
      expect(waiting.map((box) => [Math.round(box!.x), Math.round(box!.width)])).toEqual([[648, 515], [648, 515]]);
      if (outcome === 'fail') await answerGrids(false);
      // The home waits 8 s.
      await expect(page.getByText('Aucune grille en cours')).toBeVisible({ timeout: 12_000 });
      expect(await boxes()).toEqual(waiting);
      if (outcome === 'fail') return;
      await answerGrids(true);
      await expect(grids.first()).toBeVisible();
      expect(await boxes()).toEqual(waiting);
    })).toEqual([]);
  });
}

for (const width of [390, 1280]) test(`the ways to play hold in their cards when the text is twice as big, ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await answerWith(page, signedIn());
  await page.goto('/');
  await settled(page);
  const spilling = await page.locator('section', { has: page.getByRole('heading', { name: 'Jouer autrement' }) }).last().evaluate((section) => {
    // The section too: its size decides between tiles and rows.
    const all = [section as HTMLElement, ...section.querySelectorAll<HTMLElement>('*')];
    const sizes = all.map((el) => parseFloat(getComputedStyle(el).fontSize));
    all.forEach((el, i) => { el.style.fontSize = `${sizes[i]! * 2}px`; el.style.lineHeight = '1.2'; });
    return [...section.querySelectorAll('a, button')].filter((card) => {
      const words = document.createRange();
      words.selectNodeContents(card);
      return [...words.getClientRects()].some(({ right }) => right > card.getBoundingClientRect().right);
    }).map((card) => card.textContent);
  });
  expect(spilling).toEqual([]);
});

for (const width of [320, 390]) test(`the three ways to play are equals at ${width} px, a row of tiles whose words stand level`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await answerWith(page, signedIn());
  await page.goto('/');
  await settled(page);
  const cards = page.locator('section', { has: page.getByRole('heading', { name: 'Jouer autrement' }) }).last().locator('a:visible, button:visible');
  await expect(cards).toHaveCount(3);
  const shapes = await cards.evaluateAll((all) => all.map((card) => { const box = card.getBoundingClientRect(); return [box.top, box.width, box.height, card.children[1]!.getBoundingClientRect().height].map(Math.round).join(' '); }));
  expect(new Set(shapes).size).toBe(1);
});
