import { expect, type Page } from '@playwright/test';

import { settled } from './play';

export interface StartMultiplayerOptions {
  /** Stop after the salon is hydrated; do not start the game. */
  readonly stopBeforeStart?: boolean;
}

/** Presses the card of the home to play together, then what it asks on a phone. */
export async function createGame(page: Page): Promise<void> {
  await page.locator('[data-early="new-game"]').click();
  // From the keyboard: the sheet ignores a second tap that comes too soon.
  if (page.viewportSize()!.width < 1024) await page.getByRole('dialog').getByRole('button', { name: 'Crée une partie' }).press('Enter');
}

// Drive the home → create-lobby → salon → game flow against the MSW WebSocket mock (v2 surface).
export async function startMultiplayerGame(
  page: Page,
  options: StartMultiplayerOptions = {},
): Promise<void> {
  await page.goto('/');
  await settled(page);
  await createGame(page);
  await page.waitForURL(/\/lobby\/[^/]+$/);

  const startBtn = page.getByRole('button', { name: /^(Jouer|Lancer la partie)$/ });
  await expect(startBtn).toBeEnabled({ timeout: 10_000 });

  if (options.stopBeforeStart) return;

  await startBtn.click();
  await page.waitForSelector('input[data-cell-kind="letter"]', { state: 'visible', timeout: 10_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
}

/** Keeps the socket of the game within reach, to speak in the name of the server. */
export async function hearSocket(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const listen = EventTarget.prototype.addEventListener;
    EventTarget.prototype.addEventListener = function (this: EventTarget, type: string, ...rest: [never]) {
      if (type === 'message' && 'url' in this && String(this.url).includes('/lobbies/')) (window as unknown as { __socket__: WebSocket }).__socket__ = this as unknown as WebSocket;
      return listen.call(this, type, ...rest);
    };
  });
}
