// The games a guest joined follow them into their account (ADR-0066).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';

const GUEST_ID = '0192f000-0000-7000-8000-000000000001';
const REBIND = '/v1/lobbies/players/rebind';
// The app asks who is signed in again when its tab comes back, at most every 5 minutes.
const AWAY_MS = 6 * 60_000;

async function comeBack(page: Page): Promise<void> {
  await page.clock.fastForward(AWAY_MS);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
}

test('signing in in another tab hands the guest’s seats over, once', async ({ page }) => {
  const handovers: unknown[] = [];
  page.on('request', (request) => { if (request.url().endsWith(REBIND)) handovers.push(request.postDataJSON()); });
  await page.clock.install({ time: new Date('2026-05-11T10:00:00') });
  await page.addInitScript((id) => window.localStorage.setItem('bliss.session.id', id), GUEST_ID);
  const [whoami, me] = GUEST;
  await answerWith(page, [{ ...whoami, then: signedIn() }, me, { method: 'post', path: REBIND, status: 204 }]);

  // The page reads « guest » before the answer comes, and coming back too early would not ask again.
  const firstAnswer = page.waitForResponse('**/v1/auth/whoami');
  await page.goto('/');
  await (await firstAnswer).finished();
  await expect(page.getByRole('link', { name: 'Ton espace et tes réglages' })).toBeVisible();
  await comeBack(page);
  await expect(page.getByRole('link', { name: 'Ton espace, Mésange 12' })).toBeVisible();
  await expect.poll(() => handovers).toEqual([{ anonSessionId: GUEST_ID }]);

  const asked = page.waitForResponse('**/v1/auth/whoami');
  await comeBack(page);
  await asked;
  await expect(page.getByRole('link', { name: 'Ton espace, Mésange 12' })).toBeVisible();
  expect(handovers).toHaveLength(1);
});
