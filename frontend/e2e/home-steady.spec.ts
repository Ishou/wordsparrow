// What a player aims at keeps its place on the home, however late the answers come (ADR-0129 §5).
import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { answerWith, PLAYER, signedIn } from './lib/api';
import { settled } from './lib/play';

const GAMES = PERSONAS.subscriber.games!;
const LATE = 1500;

/** Every link and button that changed place once it was on screen, until the games are in. */
async function movedWhileLoading(page: Page): Promise<ReadonlyArray<string>> {
  await page.addInitScript(() => {
    const first = new Map<Element, { readonly top: number; readonly left: number; readonly right: number }>();
    const moved = new Set<string>();
    Object.assign(window, { __moved: moved, __watched: first });
    const look = () => {
      // Until its font is in, the text is laid out but not painted.
      if (document.querySelector('main h2') && document.fonts.check('16px "Nunito Variable"')) {
        for (const el of document.querySelectorAll('main a[href], main button')) {
          const { top, left, right, width } = el.getBoundingClientRect();
          if (width === 0 || top >= innerHeight) continue;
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
  await expect(page.getByRole('heading', { name: 'Tes parties' })).toBeVisible();
  await expect(page.locator('main a[href^="/lobby/"], main button:has-text("Partie")').first()).toBeAttached();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settled(page);
  expect(await page.evaluate(() => (window as unknown as { __watched: Map<Element, unknown> }).__watched.size)).toBeGreaterThan(5);
  return page.evaluate(() => [...(window as unknown as { __moved: Set<string> }).__moved]);
}

const GONE = 1;
const VISITS = {
  'games nobody expected': { rows: [], seeAll: false },
  'more games than last time': { rows: [60], seeAll: false },
  'one game fewer, finished a week ago': { rows: [60, 60], seeAll: true, until: [null, GONE] },
};

for (const [device, viewport] of Object.entries({ phone: { width: 390, height: 844 }, computer: { width: 1280, height: 900 } })) {
  test.describe(`the home on a ${device}`, () => {
    test.use({ viewport });

    for (const [visit, games] of Object.entries(VISITS)) test(`keeps its links in place with ${visit}`, async ({ page }) => {
      await page.addInitScript(([name, kept]) => {
        localStorage.setItem('wordsparrow.signedInAs', name);
        localStorage.setItem('wordsparrow.home', JSON.stringify({ games: kept }));
      }, [PLAYER.displayName, { width: viewport.width, ...games }] as const);
      await answerWith(page, [...signedIn(), { path: '/v1/users/me/lobbies', body: 'until' in games ? GAMES.slice(0, 1) : GAMES, lateMs: LATE }]);
      expect(await movedWhileLoading(page)).toEqual([]);
    });
  });
}

for (const width of [390, 1280]) test(`the ways to play hold in their cards when the text is twice as big, ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await answerWith(page, signedIn());
  await page.goto('/');
  await settled(page);
  const spilling = await page.locator('section', { has: page.getByRole('link', { name: /^Rejoindre/ }) }).last().evaluate((section) => {
    const all = [...section.querySelectorAll<HTMLElement>('*')];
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
