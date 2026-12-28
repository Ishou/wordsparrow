/**
 * Lobby WAITING-phase overflow probe (ADR-0036 §Context finding #5).
 *
 * On a narrow phone the salon (player list + grid-size picker + buttons)
 * is taller than the space left for <main>. The original bug let that
 * content paint outside <main>'s box, over what sits below it.
 *
 * AppShell's <main> is the page's single scroll container: it is capped
 * to the viewport and must scroll its content. The probe checks that the
 * content is taller than <main> (else it proves nothing), that <main>
 * clips it, and that the last control can be scrolled fully into view.
 */
import { expect, test } from '@playwright/test';

import { startMultiplayerGame } from './lib/multiHelpers';

test('lobby WAITING phase: WaitingRoom content does not overflow <main> at 375 px', async ({ page }) => {
  // 375×667 — the narrowest common phone viewport (iPhone SE). The
  // overflow was observed at 320–375 px; 375 is the canonical probe
  // width per ADR-0036 §6.
  await page.setViewportSize({ width: 375, height: 667 });

  // Seeds a WAITING-phase lobby via the MSW WebSocket mock and stops
  // before clicking "Jouer". The helper waits for the
  // button to be enabled, so the WaitingRoom is fully rendered when
  // this returns.
  await startMultiplayerGame(page, { stopBeforeStart: true });

  // One animation frame so the flex layout engine has flushed any
  // post-hydration style mutations before we measure.
  await page.evaluate(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

  const main = page.locator('#main-content');
  const box = await main.evaluate((el) => ({
    scrollHeight: el.scrollHeight,
    clientHeight: el.clientHeight,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
    overflowY: getComputedStyle(el).overflowY,
    top: el.getBoundingClientRect().top,
    bottom: el.getBoundingClientRect().bottom,
    pageScrollHeight: document.documentElement.scrollHeight,
  }));

  expect(box.scrollHeight, 'salon must be taller than <main> for this probe to mean anything')
    .toBeGreaterThan(box.clientHeight);
  // Clipped and scrollable: nothing paints outside <main>, and <main> itself stays on screen.
  expect(box.overflowY).toBe('auto');
  expect(box.bottom).toBeLessThanOrEqual(667);
  expect(box.pageScrollHeight).toBeLessThanOrEqual(667);
  expect(box.scrollWidth).toBeLessThanOrEqual(box.clientWidth);

  // Scrolled to the end, the last control sits entirely inside <main>.
  await main.evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const last = await main.getByRole('button', { name: 'Quitter' }).boundingBox();
  expect(last).not.toBeNull();
  expect(last!.y).toBeGreaterThanOrEqual(box.top);
  expect(last!.y + last!.height).toBeLessThanOrEqual(box.bottom);
});
