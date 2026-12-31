// The host removes a player (ADR-0029): the code changes in its place, and who has no seat any more is told so once coming back has failed.
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { settled } from './lib/play';
import { touchZones } from './lib/touch';

interface Seam {
  addRacers(id: string, count: number): void;
  evict(id: string, sessionId: string): void;
  giveOwnershipToBot(id: string): void;
  sayGone(): void;
}

const GONE = 'Tu n’es plus dans cette partie';

const loseSeat = (page: Page) => page.evaluate(() => {
  const server = __gameWsTest__ as unknown as Seam;
  const id = location.pathname.split('/').pop()!;
  server.giveOwnershipToBot(id);
  server.evict(id, localStorage.getItem('bliss.session.id')!);
});
const sayGone = (page: Page) => page.evaluate(() => (__gameWsTest__ as unknown as Seam).sayGone());

async function withLucie(page: Page): Promise<void> {
  await startMultiplayerGame(page, { stopBeforeStart: true });
  await page.evaluate(() => (__gameWsTest__ as unknown as Seam).addRacers(location.pathname.split('/').pop()!, 1));
  await page.getByRole('button', { name: 'Nouveau code' }).click();
  await expect(page.getByRole('button', { name: 'Retirer Lucie' })).toBeVisible();
  // The robot, which joins by itself.
  await expect(page.getByRole('button', { name: /^Retirer/ })).toHaveCount(2, { timeout: 10_000 });
  await settled(page);
}

for (const { night, ...viewport } of [{ width: 390, height: 844, night: true }, { width: 1280, height: 800, night: false }]) {
  test.describe(`${viewport.width} px wide, ${night ? 'at night' : 'by day'}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page }) => { if (night) await atNight(page); });

    test('in the waiting room, the new code comes where the old one was', async ({ page }) => {
      await withLucie(page);
      await page.getByRole('button', { name: 'Afficher le code' }).click();
      const invitation = page.getByRole('region', { name: 'Code de partie' });
      const code = invitation.getByText(/^[A-HJKM-NP-Z2-9]{6}$/);
      const old = await code.textContent();
      await page.evaluate(() => {
        const places = new Set<string>();
        Object.assign(window, { __places__: places });
        const card = document.querySelector('section[aria-label="Code de partie"]')!;
        const look = () => {
          places.add([card, ...card.querySelectorAll('button')].map((el) => { const { y, x, width, height } = el.getBoundingClientRect(); return [x, y + scrollY, width, height].map(Math.round).join(' '); }).join('|'));
          requestAnimationFrame(look);
        };
        look();
      });
      await page.getByRole('button', { name: 'Retirer Lucie' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Retirer Lucie ?' })).toBeVisible();
      await settled(page);
      await runAxe(page, 'the question');
      await page.getByRole('button', { name: 'Je retire Lucie' }).click();
      await expect(page.getByRole('button', { name: 'Retirer Lucie' })).toHaveCount(0);
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(code).not.toHaveText(old!);
      await expect(page.getByRole('heading', { name: /^Joueurs, 2 sur 8/ })).toBeFocused();
      expect(await page.evaluate(() => (window as unknown as { __places__: Set<string> }).__places__.size)).toBe(1);
    });

    for (const game of ['shared game', 'race']) test(`during a ${game}, from the menu of the grid, which does not move`, async ({ page }) => {
      await withLucie(page);
      if (game === 'race') {
        await page.evaluate(() => { __gameWsTest__.getLobby(location.pathname.split('/').pop()!).mode = 'RACE'; });
        await page.getByRole('button', { name: 'Nouveau code' }).click();
      }
      await page.getByRole('button', { name: /^Lancer la/ }).click();
      const cell = page.locator('input[data-cell-kind="letter"]').first();
      await cell.waitFor();
      await settled(page);
      const before = await cell.boundingBox();
      await page.getByRole('button', { name: 'Options de la grille' }).click();
      await page.getByRole('button', { name: 'Retirer un joueur' }).click();
      const list = page.getByRole('dialog', { name: 'Joueurs, 3 sur 8' });
      await expect(list).toBeVisible();
      await settled(page);
      await runAxe(page, 'the players');
      expect((await touchZones(page, '[data-cell-kind]')).filter(({ answers }) => Math.min(...answers) < 44)).toEqual([]);
      await list.getByRole('button', { name: 'Retirer Lucie' }).click();
      await page.getByRole('button', { name: 'Je retire Lucie' }).click();
      await expect(page.getByRole('alertdialog')).toHaveCount(0);
      await expect(page.locator('input[data-cell-kind="letter"]:focus')).toHaveCount(1);
      expect(await cell.boundingBox()).toEqual(before);
      await page.getByRole('button', { name: 'Options de la grille' }).click();
      await page.getByRole('button', { name: 'Retirer un joueur' }).click();
      await expect(page.getByRole('dialog', { name: 'Joueurs, 2 sur 8' })).toBeVisible();
    });

    for (const when of ['at once', 'on their return']) test(`whoever has no seat any more is told so ${when}, may type a code, and finds no trace of the game at home`, async ({ page }) => {
      await startMultiplayerGame(page);
      const address = new URL(page.url()).pathname;
      const keptGames = () => page.evaluate(() => (JSON.parse(localStorage.getItem('wordsparrow.home') ?? '{}') as { games?: { last?: { list: ReadonlyArray<{ id: string }> } } }).games?.last?.list.map(({ id }) => `/lobby/${id}`));
      await expect.poll(keptGames).toContain(address);
      await loseSeat(page);
      if (when === 'at once') await sayGone(page);
      else await page.evaluate(() => __gameWsTest__.dropAll());
      await expect(page.getByRole('heading', { level: 1, name: GONE })).toBeFocused();
      await settled(page);
      await runAxe(page, 'no seat any more');
      await page.getByRole('button', { name: 'J’ai un code' }).click();
      await page.waitForURL('**/join');
      expect(await keptGames()).toEqual([]);

      await page.addInitScript((gone) => {
        new MutationObserver(() => { if (document.querySelector(`a[href="${gone}"]`)) Object.assign(window, { __shown__: true }); }).observe(document, { childList: true, subtree: true });
      }, address);
      await page.goto('/');
      await settled(page);
      expect(await page.evaluate(() => '__shown__' in window)).toBe(false);
    });

    test('the address of a game without a seat in it asks for the code', async ({ page }) => {
      await page.goto('/');
      await settled(page);
      await page.evaluate(async () => {
        const host = '0190e3a4-7a2c-7c9e-8f1a-0000000000aa';
        const answer = await fetch('https://game.wordsparrow.io/v1/lobbies', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ownerSessionId: host, ownerPseudonym: 'Camille' }) });
        const { id } = await answer.json() as { id: string };
        (__gameWsTest__ as unknown as Seam).evict(id, host);
        window.history.pushState({}, '', `/lobby/${id}`);
        window.dispatchEvent(new PopStateEvent('popstate'));
      });
      await page.waitForURL('**/join');
      const words = page.getByRole('alert').filter({ hasText: 'Il faut le code de cette partie pour y entrer.' });
      await expect(words).toBeVisible();
      await page.reload();
      await expect(words).toBeVisible();
    });

    test('a seat that has only changed hands is found again without a word', async ({ page }) => {
      await startMultiplayerGame(page);
      const cell = page.locator('input[data-cell-kind="letter"]').first();
      const before = await cell.boundingBox();
      await page.evaluate(() => {
        const said = new Set<string>();
        Object.assign(window, { __said__: said });
        new MutationObserver(() => { for (const el of document.querySelectorAll('h1, [role=alert], [data-testid=toast], [data-testid=connection-notice]')) said.add(el.textContent ?? ''); }).observe(document.body, { childList: true, subtree: true, characterData: true });
      });
      await sayGone(page);
      await page.waitForTimeout(6_000);
      await expect(cell).toBeVisible();
      expect(await cell.boundingBox()).toEqual(before);
      expect(await page.evaluate(() => [...(window as unknown as { __said__: Set<string> }).__said__].filter((words) => !/^(Avec|Juste toi)/.test(words)))).toEqual([]);
    });
  });
}
