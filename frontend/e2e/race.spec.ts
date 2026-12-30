import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { boxOf, gridView, inHand, key, letters, PHONE, settled, still } from './lib/play';
import { startMultiplayerGame } from './lib/multiHelpers';
import { placeRacers, raceTrack, startRace } from './lib/race';

const RACERS = [{ percent: 40 }, { percent: 80 }, { percent: 98 }];

test.describe('a race on a phone', () => {
  test.use(PHONE);

  test('drops the keys before zero, then has the first cell in hand', async ({ page }) => {
    await startRace(page, 2);
    await expect(page.getByText('La même grille pour chacun')).toBeVisible();
    const middle = async (role: 'heading' | 'button', name: string) => boxOf(page.getByRole(role, { name, exact: true })).then(({ y, height }) => y + height / 2);
    expect(Math.abs((await middle('heading', 'Course')) - (await middle('button', 'Retour')))).toBeLessThan(1);
    await page.keyboard.press('d');
    await expect(letters(page)).toHaveCount(0);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    await expect(letters(page).first()).toBeFocused();
    await key(page, 'D').click();
    await expect(letters(page).first()).toHaveValue('D');
  });

  test('moves nothing of the grid when somebody advances, then wins', async ({ page }) => {
    await startRace(page, 2);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    await settled(page);
    await still(page);
    const stage = gridView(page).locator('> div').first();
    const before = { view: await boxOf(gridView(page)), stage: await stage.getAttribute('style'), cell: await inHand(page).getAttribute('aria-label') };
    await placeRacers(page, RACERS);
    await expect(raceTrack(page)).toHaveAccessibleName(/place [12], [89]\d/);
    await expect(page.getByText('a gagné. Tu peux finir ta grille.')).toBeVisible({ timeout: 10_000 });
    expect({ view: await boxOf(gridView(page)), stage: await stage.getAttribute('style'), cell: await inHand(page).getAttribute('aria-label') }).toEqual(before);
    await runAxe(page, 'race won by another');

    await key(page, 'D').click();
    await page.getByRole('button', { name: 'Voir le résultat' }).click();
    await page.getByRole('button', { name: 'Finir ma grille' }).click();
    await expect(letters(page).first()).toHaveValue('D');
    await expect(letters(page).nth(1)).toBeFocused();
  });
});

for (const [width, height, friends] of [[1366, 650, 5], [1280, 600, 6], [1280, 800, 6]] as const) {
  test(`keeps everything beside the grid within reach in a window of ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await startRace(page, friends);
    await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
    const inside = async (role: 'button' | 'link', name: string) => {
      const target = page.getByRole(role, { name, exact: true });
      await target.scrollIntoViewIfNeeded();
      const { y, height: tall } = await boxOf(target);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y + tall).toBeLessThanOrEqual(height);
      await target.click({ trial: true });
    };
    await inside('link', 'Aide');
    await placeRacers(page, [{ percent: 40 }, { percent: 100 }]);
    await expect(page.getByText('a gagné. Tu peux finir ta grille.')).toBeVisible({ timeout: 10_000 });
    await inside('link', 'Aide');
    await inside('button', 'Voir le résultat');
  });
}

test('keeps every letter of a racer through a cut, those typed meanwhile included', async ({ page }) => {
  await startRace(page, 2);
  await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
  const cut = (off: boolean) => page.evaluate((now) => { __gameWsTest__.setOutage(now); if (now) __gameWsTest__.dropAll(); }, off);
  // The server's copy, where only what was sent can be.
  const kept = () => page.evaluate(() => __gameWsTest__.getLobby(location.pathname.split('/').pop()!).game.entries.map((e) => e.letter).join(''));
  await page.keyboard.press('x');
  await expect.poll(kept).toBe('X');
  await cut(true);
  await page.keyboard.press('y');
  await expect(page.getByTestId('connection-notice')).toBeVisible({ timeout: 10_000 });
  await cut(false);
  await expect.poll(kept, { timeout: 15_000 }).toBe('XY');
  await expect(letters(page).nth(0)).toHaveValue('X');
  await expect(letters(page).nth(1)).toHaveValue('Y');
  await expect(letters(page).nth(2)).toBeFocused();
});

const askToGiveUp = async (page: Page) => {
  await page.getByRole('button', { name: 'Options de la grille' }).click();
  await page.getByRole('button', { name: /^Abandonner la course/ }).click();
};

test('asks before giving up, gives the cell back to who stays, and shows the result to who leaves', async ({ page }) => {
  await startRace(page, 2);
  await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
  await askToGiveUp(page);
  await page.getByRole('button', { name: 'Continuer ma grille' }).click();
  await expect(letters(page).first()).toBeFocused();
  await askToGiveUp(page);
  await page.getByRole('button', { name: 'Abandonner', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Tu as abandonné' })).toBeVisible();
});

test('takes over, from its result, a race whose host has left for good', async ({ page }) => {
  await startRace(page, 2);
  await expect(inHand(page)).toBeVisible({ timeout: 5_000 });
  await askToGiveUp(page);
  await page.getByRole('button', { name: 'Abandonner', exact: true }).click();
  await page.evaluate(() => __gameWsTest__.hostLeaves(location.pathname.split('/').pop()!));
  await expect(page.getByText('Cette partie n’a plus d’hôte').first()).toBeVisible();
  await runAxe(page, 'result without a host');
  await page.getByRole('button', { name: 'Reprendre la partie' }).click();
  await expect(page.getByRole('button', { name: 'Passer à la course suivante' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reprendre la partie' })).toHaveCount(0);
});

test('takes over, from its waiting room, a game whose host has left for good', async ({ page }) => {
  await startMultiplayerGame(page, { stopBeforeStart: true });
  await page.evaluate(() => __gameWsTest__.hostLeaves(location.pathname.split('/').pop()!));
  await expect(page.getByRole('heading', { name: 'Cette partie n’a plus d’hôte' })).toBeVisible();
  await runAxe(page, 'waiting room without a host');
  await page.getByRole('button', { name: 'Reprendre la partie' }).click();
  await expect(page.getByRole('button', { name: 'Lancer la partie' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Partie à plusieurs' })).toBeFocused();
});

test('gives each of the two games the room its words need when the text is twice as large', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await startMultiplayerGame(page, { stopBeforeStart: true });
  const games = page.getByRole('group', { name: 'Le jeu' }).getByRole('button');
  for (const width of [320, 360, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect((await boxOf(games.first())).y).toBe((await boxOf(games.last())).y);
    const overflows = await games.evaluateAll((tiles) => tiles.map((tile) => {
      const words = [...tile.querySelectorAll<HTMLElement>('span span')];
      const sizes = words.map((el) => parseFloat(getComputedStyle(el).fontSize));
      words.forEach((el, i) => Object.assign(el.style, { fontSize: `${sizes[i]! * 2}px`, lineHeight: '1.3' }));
      return words;
    }).map((words) => {
      const over = words.some((el) => {
        const text = document.createRange();
        text.selectNodeContents(el);
        const [inner, outer] = [text.getBoundingClientRect(), el.closest('button')!.getBoundingClientRect()];
        return inner.left < outer.left || inner.right > outer.right;
      });
      return over;
    }));
    expect(overflows, `${width}px`).toEqual([false, false]);
    await games.evaluateAll((tiles) => tiles.forEach((tile) => tile.querySelectorAll('span span').forEach((el) => el.removeAttribute('style'))));
  }
});
