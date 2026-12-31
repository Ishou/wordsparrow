// A player who is away keeps their seat in the waiting room (ADR-0055): the others read it, and nothing moves.
import { expect, test, type Page } from '@playwright/test';

import { runAxe } from './lib/axeRun';
import { atNight } from './lib/display';
import { startMultiplayerGame } from './lib/multiHelpers';
import { settled } from './lib/play';

interface Seam {
  giveOwnershipToBot(id: string): void;
  setAbsent(id: string, me: string, absent: boolean): void;
}

const othersAway = (page: Page, absent: boolean) => page.evaluate((away) => {
  (__gameWsTest__ as unknown as Seam).setAbsent(location.pathname.split('/').pop()!, localStorage.getItem('bliss.session.id')!, away);
}, absent);
const places = (page: Page) => page.evaluate(() => [...document.querySelectorAll('main section, main li, main button')].map((el) => {
  const { x, y, width, height } = el.getBoundingClientRect();
  return [el.tagName, x, y, width, height].join(' ');
}));

async function waitingWithRobot(page: Page): Promise<void> {
  await startMultiplayerGame(page, { stopBeforeStart: true });
  // The robot joins by itself.
  await expect(page.getByText('En ligne')).toHaveCount(1, { timeout: 10_000 });
}

for (const { night, ...viewport } of [{ width: 390, height: 844, night: true }, { width: 1280, height: 800, night: false }]) {
  test.describe(`${viewport.width} px wide, ${night ? 'at night' : 'by day'}`, () => {
    test.use({ viewport });
    test.beforeEach(async ({ page }) => { if (night) await atNight(page); });

    test('a guest reads that the host is away, then back', async ({ page }) => {
      await waitingWithRobot(page);
      await page.evaluate(() => (__gameWsTest__ as unknown as Seam).giveOwnershipToBot(location.pathname.split('/').pop()!));
      await othersAway(page, false);
      const starts = page.getByRole('heading', { name: /va lancer la partie$/ });
      const away = page.getByRole('heading', { name: 'L’hôte n’est pas là pour l’instant' });
      await expect(starts).toBeVisible();
      await settled(page);
      const before = await places(page);
      await othersAway(page, true);
      await expect(away).toBeVisible();
      await expect(starts).toHaveCount(0);
      await expect(page.getByText('Pas là pour l’instant', { exact: true })).toBeVisible();
      expect(await places(page)).toEqual(before);
      await runAxe(page, 'waiting room, host away');
      await othersAway(page, false);
      await expect(starts).toBeVisible();
      expect(await places(page)).toEqual(before);
    });

    test('the host starts a shared game without who is away, but not a race alone', async ({ page }) => {
      await waitingWithRobot(page);
      await page.getByRole('button', { name: 'Course chacun sa grille' }).click();
      const start = page.getByRole('button', { name: 'Lancer la course' });
      await expect(start).toBeEnabled();
      await start.focus();
      await settled(page);
      const before = await places(page);
      await othersAway(page, true);
      const waits = page.getByRole('button', { name: 'En attente d’un autre joueur' });
      await expect(waits).toBeDisabled();
      await expect(waits).toBeFocused();
      await expect(page.getByRole('status').filter({ hasText: 'En attente d’un autre joueur' })).toHaveCount(1);
      await page.keyboard.press('Enter');
      await expect(waits).toBeFocused();
      await settled(page);
      expect(await places(page)).toEqual(before);
      await runAxe(page, 'waiting room, race without the others');
      await othersAway(page, false);
      await expect(start).toBeEnabled();
      await expect(start).toBeFocused();
      await othersAway(page, true);
      await page.getByRole('button', { name: 'Ensemble une seule grille' }).click();
      await page.getByRole('button', { name: 'Lancer la partie' }).click();
      await expect(page.locator('input[data-cell-kind="letter"]').first()).toBeVisible();
    });
  });
}
