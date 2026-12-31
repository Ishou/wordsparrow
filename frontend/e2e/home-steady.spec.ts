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

for (const { grids, first, then } of [
  { grids: 20, first: 'under the lines as soon as the grids are known', then: 'the same place' },
  { grids: 5, first: 'nowhere while a game could still come', then: 'beside the title' },
]) test(`« Voir les N » never moves on a computer, ${grids} grids: ${first}, then ${then}`, async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await become(page, { ...PERSONAS.subscriber, past: Array.from({ length: grids }, () => 40), custom: [], ...(grids === 5 && { games: [] }) }, 'apresMidi');
  await page.addInitScript(() => {
    const send = window.fetch;
    const held = (name: string) => new Promise<void>((give) => Object.assign(window, { [name]: give }));
    const [lists, games] = [held('__answerLists'), held('__answerGames')];
    window.fetch = async (input, init) => {
      const asked = input instanceof Request ? input.url : String(input);
      if (asked.includes('/puzzles/daily/list')) await lists;
      if (asked.endsWith('/lobbies')) await games;
      return send(input, init);
    };
  });
  const answer = (name: '__answerLists' | '__answerGames') => page.evaluate((given) => (window as unknown as Record<string, () => void>)[given]!(), name);
  const links = page.locator('[data-resume] a[href="/grilles/en-cours"]:visible');
  const places = () => links.evaluateAll((all) => all.map((link) => { const { right, bottom } = link.getBoundingClientRect(); return [Math.round(right), Math.round(bottom)]; }));
  const waiting = page.locator('[data-resume] [aria-busy="true"]');
  const week = page.locator('[data-week]');
  // Three seconds without the games, and the grids show alone: however slow the machine, that time stands still here.
  await page.clock.install();
  const stop = async () => page.clock.pauseAt(await page.evaluate(() => Date.now() + 2_000));

  await page.goto('/');
  await expect(week).toHaveAttribute('aria-busy', 'true');
  await expect(waiting).toBeVisible();
  expect(await places()).toEqual([]);
  await stop();
  await answer('__answerLists');
  await expect(week).not.toHaveAttribute('aria-busy');
  await expect(waiting).toBeVisible();
  const early = await places();
  expect(early).toHaveLength(grids === 5 ? 0 : 1);
  await answer('__answerGames');
  await expect(links).toHaveText(/\d+/);
  const last = await places();
  if (early.length > 0) expect(last).toEqual(early);

  await page.reload();
  await answer('__answerLists');
  // The next visit has the games of this one, and waits for nothing.
  await expect(links).toHaveCount(1);
  await expect(waiting).toHaveCount(0);
  expect(await places()).toEqual(last);
  await answer('__answerGames');
  await expect(links).toHaveText(/\d+/);
  expect(await places()).toEqual(last);
});

const FEW = { ...PERSONAS.subscriber, past: [40, 0, 70], custom: [], games: GAMES.slice(0, 2) };
const JOINED = { ...GAMES[4]!, lastActivityAt: new Date().toISOString() };
const CHANGES = {
  'the same games': { games: FEW.games, says: 'Avec Léa et Tom' },
  'a new game': { games: [JOINED, ...FEW.games], says: 'Avec Léa et Tom' },
  'a game gone': { games: FEW.games.slice(1), says: 'Partie à 3 introuvable, finie ou quittée' },
  'a slow server': { games: FEW.games, says: 'Avec Léa et Tom', slowMs: 9_000 },
  'an unreachable server': { games: null, says: 'Partie à 3', slowMs: 50_000 },
};

/** Once `e2e.games` is set, the next visit is told who is there and which games there are when `__tell` is called. */
async function holdNextVisit(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const send = window.fetch;
    const next = sessionStorage.getItem('e2e.games');
    const told = new Promise<void>((give) => Object.assign(window, { __tell: give }));
    window.fetch = async (input, init) => {
      const asked = input instanceof Request ? input.url : String(input);
      if (asked.includes('/v1/lobbies/')) return Response.json({ type: 'about:blank', title: 'gone', status: 404 }, { status: 404 });
      const lobbies = asked.endsWith('/lobbies');
      if (next === null || !(lobbies || asked.endsWith('/auth/whoami'))) return send(input, init);
      await told;
      if (next === 'null') throw new TypeError('unreachable');
      return lobbies ? Response.json(JSON.parse(next)) : send(input, init);
    };
  });
}

for (const [change, { games, says, slowMs = 0 }] of Object.entries<{ games: ReadonlyArray<unknown> | null; says: string; slowMs?: number }>(CHANGES)) for (const width of change === 'a new game' ? [390, 900, 1280] : [390, 1280]) test(`the list of the last visit shows at once and moves nothing with ${change}, ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 });
  await page.clock.install();
  await become(page, FEW, 'apresMidi');
  await holdNextVisit(page);
  const cards = page.locator('[data-resume] li:not([aria-hidden]) a[href]');
  const hrefs = () => cards.evaluateAll((all) => all.map((card) => card.getAttribute('href')));
  await page.goto('/');
  await expect(cards.filter({ hasText: 'Avec Léa et Tom' })).toHaveCount(1);
  await expect(page.getByRole('link', { name: 'Voir les 4' }).first()).toBeAttached();
  const last = await hrefs();
  expect(last).toHaveLength(5);
  await page.evaluate((next) => sessionStorage.setItem('e2e.games', next), JSON.stringify(games));

  expect(await movedWhileLoading(page, async () => {
    expect(await hrefs()).toEqual(last);
    await expect(cards.filter({ hasText: 'Partie à 3' })).toHaveCount(1);
    await expect(page.getByText(/^Voir les \d/)).toHaveCount(0);
    if (slowMs) await page.clock.fastForward(slowMs);
    await page.evaluate(() => (window as unknown as { __tell: () => void }).__tell());
    if (slowMs) await page.clock.fastForward(slowMs);
    await expect(cards.filter({ hasText: says })).toHaveCount(1);
    await expect(page.locator('[data-resume] a[href="/grilles/en-cours"]').first()).toHaveText(games ? `Voir les ${games.length + 2}` : 'Voir tout');
  })).toEqual([]);
  expect((await hrefs()).slice(0, 5)).toEqual(last);
  expect((await hrefs()).slice(5)).toEqual(change === 'a new game' ? [`/lobby/${JOINED.id}`] : []);

  if (change !== 'a game gone') return;
  await cards.filter({ hasText: says }).click();
  await expect(page.getByRole('heading', { name: 'Partie introuvable' })).toBeVisible();
  await page.getByRole('button', { name: 'Accueil' }).click();
  await expect(cards.first()).toBeVisible();
  expect(await hrefs()).not.toContain(`/lobby/${FEW.games[0]!.id}`);
});

const LONG = ['Anne-Charlotte Montgolfier-Duval', 'Maximilien de la Tour-Beauregard', 'Barthélemy-Emmanuel Kerguelen'].map((pseudonym) => ({ pseudonym, self: false }));
const kept = PERSONAS.subscriber.games![0]!;
const became = (over: object, days = 1) => ({ ...kept, playerCount: 4, players: [{ pseudonym: 'Mésange', self: true }, ...LONG], lastActivityAt: new Date(Date.now() - days * 86_400_000).toISOString(), ...over });
const OUTCOMES = {
  'became something else': [
    became({ state: 'COMPLETED', stillToFinish: false }, 5), became({ state: 'COMPLETED', stillToFinish: true }), became({ stillToFinish: false }), became({ stillToFinish: true }),
    became({ stillToFinish: true, ownerless: true }), became({ state: 'WAITING' }), became({ state: 'WAITING', ownerless: true }), became({ ownerless: true }), null,
  ],
  'were played or finished on another day': [0, 2, 3, 4, 5, 6].flatMap((days) => [became({}, days), became({ state: 'COMPLETED' }, days)]),
};

for (const [what, outcomes] of Object.entries(OUTCOMES)) for (const width of [360, 375, 390, 540, 768, 1280]) test(`games that ${what}, with friends whose names are long, move nothing, ${width} px`, async ({ page }) => {
  const id = (i: number) => `${kept.id.slice(0, -2)}${i + 10}`;
  await page.setViewportSize({ width, height: 900 });
  await become(page, { ...PERSONAS.subscriber, past: [], custom: [], games: outcomes.map((_, i) => ({ ...kept, id: id(i) })) }, 'apresMidi');
  await holdNextVisit(page);
  const lines = page.locator('[data-resume] li:not([aria-hidden]) :is(a, button)');
  await page.goto('/');
  await expect(lines.first()).toContainText('Avec Léa et Tom');
  await page.evaluate((next) => sessionStorage.setItem('e2e.games', next), JSON.stringify(outcomes.flatMap((game, i) => (game ? [{ ...game, id: id(i) }] : []))));
  expect(await movedWhileLoading(page, async () => {
    await expect(lines).toHaveCount(outcomes.length);
    await expect(lines.first()).toContainText('Partie à 3');
    await page.evaluate(() => (window as unknown as { __tell: () => void }).__tell());
    await expect(lines.filter({ hasText: 'Avec Anne' }).first()).toBeAttached();
  })).toEqual([]);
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
