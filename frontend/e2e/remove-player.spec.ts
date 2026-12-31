// Who has no seat any more is told so once coming back has failed (ADR-0029).
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { settled } from './lib/play';

interface Seam {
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

for (const { night, ...viewport } of [{ width: 390, height: 844, night: true }, { width: 1280, height: 800, night: false }]) {
  test.describe(`${viewport.width} px wide, ${night ? 'at night' : 'by day'}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page }) => { if (night) await atNight(page); });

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
      await expect(page.getByText('Code invalide ou partie privée', { exact: false })).toBeVisible();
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
