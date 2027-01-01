import { expect, test, type Page } from '@playwright/test';

import { fr } from '../src/ui/i18n/messages.fr';
import { runAxe } from './lib/axeRun';
import { hearSocket, startMultiplayerGame } from './lib/multiHelpers';
import { PHONE, settled, tapCell } from './lib/play';

const cell = (page: Page, col: number) => page.locator(`input[data-cell-kind="letter"][data-row="0"][data-col="${col}"]`);

/** Speaks for the server, whose state follows. */
const tell = (page: Page, event: 'gameSolved' | 'gameStarted') => page.evaluate((type) => {
  const lobby = __gameWsTest__.getLobby(location.pathname.split('/').pop()!);
  const game = { ...lobby.game, entries: [], lockedPositions: [], startedAt: new Date().toISOString() } as never as { puzzle: unknown };
  const said = type === 'gameSolved' ? { type, durationMs: 60_000, finalEntries: lobby.game.entries } : { type, ...game };
  Object.assign(lobby, type === 'gameSolved' ? { state: 'COMPLETED' } : { state: 'IN_PROGRESS', game });
  (window as unknown as { __socket__: WebSocket }).__socket__.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(said) }));
}, event);

for (const [device, use] of [['a phone', PHONE], ['a computer', {}]] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);
    test('the grid of a finished shared game can be seen again, even once the next game has started', async ({ page }) => {
      await hearSocket(page);
      await startMultiplayerGame(page);
      await tapCell(cell(page, 1));
      for (const letter of 'DEMO') await page.keyboard.press(letter);
      await expect(cell(page, 4)).toHaveAttribute('aria-readonly', 'true');
      await tell(page, 'gameSolved');

      const look = page.getByRole('button', { name: fr['play.win.look'] });
      await look.click();
      await expect(cell(page, 1)).toHaveValue('D');
      await expect(page.getByRole('timer')).toHaveText('01:00');
      const back = page.getByRole('button', { name: 'Retour', exact: true });
      await expect(back).toBeFocused();
      await back.click();
      await expect(look).toBeFocused();

      await look.click();
      await settled(page);
      const before = await cell(page, 1).boundingBox();
      await tell(page, 'gameStarted');
      await expect(page.getByText(fr['v2.multiplayer.finished.nextGame'])).toBeVisible();
      await expect(cell(page, 4)).toHaveValue('O');
      expect(await cell(page, 1).boundingBox()).toEqual(before);
      await runAxe(page, 'the finished grid, the next game started');

      await page.getByRole('button', { name: fr['v2.multiplayer.finished.join'] }).click();
      await expect(cell(page, 1)).toHaveValue('');
      await expect(cell(page, 1)).toBeFocused();
    });
  });
}
