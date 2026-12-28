import { expect, type Page } from '@playwright/test';

import { settled } from './play';

export interface StartMultiplayerOptions {
  /** Stop after the salon is hydrated; do not start the game. */
  readonly stopBeforeStart?: boolean;
}

// Drive the grilles → create-lobby → salon → game flow against the MSW WebSocket mock (v2 surface).
export async function startMultiplayerGame(
  page: Page,
  options: StartMultiplayerOptions = {},
): Promise<void> {
  await page.goto('/grilles/multijoueur');
  await settled(page);
  await page.getByRole('button', { name: 'Nouvelle partie' }).click();
  await page.waitForURL(/\/lobby\/[^/]+$/);

  const startBtn = page.getByRole('button', { name: /^(Jouer|Lancer la partie)$/ });
  await expect(startBtn).toBeEnabled({ timeout: 10_000 });

  if (options.stopBeforeStart) return;

  await startBtn.click();
  await page.waitForSelector('input[data-cell-kind="letter"]', { state: 'visible', timeout: 10_000 });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => r(null))));
}
