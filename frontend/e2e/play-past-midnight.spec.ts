// The grid of the day changes at midnight UTC, under a page that is open.
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { letterAt, letters, PHONE, settled, tapCell } from './lib/play';

test.use(PHONE);

const day = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });

async function openTheEveningBefore(page: Page) {
  await answerWith(page, GUEST);
  await page.clock.install({ time: new Date('2026-06-10T23:50:00Z') });
  await page.goto('/aide');
  await page.goto('/play');
  await expect(day(page, 'Mercredi 10')).toBeVisible();
  await expect(letters(page).first()).toBeAttached();
  await settled(page);
}

async function reloadAfterMidnight(page: Page) {
  await page.clock.setFixedTime(new Date('2026-06-11T00:10:00Z'));
  await page.reload();
  await settled(page);
}

test('a grid begun before midnight is still there when the page loads again', async ({ page }) => {
  await openTheEveningBefore(page);
  await tapCell(letterAt(page, 1, 2));
  await page.keyboard.press('Q');
  await reloadAfterMidnight(page);
  await expect(day(page, 'Mercredi 10')).toBeVisible();
  await expect(letterAt(page, 1, 2)).toHaveValue('Q');
  await page.goto('/play');
  await expect(day(page, 'Jeudi 11')).toBeVisible();
});

test('it is still there with a sheet of the page open', async ({ page }) => {
  await openTheEveningBefore(page);
  await tapCell(letterAt(page, 1, 2));
  await page.keyboard.press('Q');
  await page.getByRole('button', { name: 'Options de la grille' }).click();
  await page.getByRole('dialog').getByRole('button', { name: /^Signaler/ }).click();
  await expect(page.getByRole('dialog', { name: 'Signaler cette définition' })).toBeVisible();
  await reloadAfterMidnight(page);
  await expect(day(page, 'Mercredi 10')).toBeVisible();
});

test('a guest who checks after midnight keeps the grid, and signs in to come back to it', async ({ page }) => {
  await openTheEveningBefore(page);
  await tapCell(letterAt(page, 1, 2));
  await page.keyboard.press('Q');
  const asked: string[] = [];
  page.on('request', (request) => { const { pathname, search } = new URL(request.url()); if (pathname.endsWith('/puzzles/daily')) asked.push(search); });
  await page.clock.setFixedTime(new Date('2026-06-11T00:10:00Z'));
  await page.getByRole('button', { name: 'Vérifier' }).click();
  const sheet = page.getByRole('dialog', { name: 'Connecte-toi pour vérifier ta grille' });
  await expect(sheet).toBeVisible();
  const google = new URL((await sheet.getByRole('link', { name: 'Continuer avec Google' }).getAttribute('href'))!);
  expect(new URL(google.searchParams.get('return_to')!).search).toBe('?date=2026-06-10');
  await expect(sheet.getByRole('link', { name: 'Recevoir un code par e-mail' })).toHaveAttribute('href', `/connexion?returnTo=${encodeURIComponent('/play?date=2026-06-10')}`);
  await page.waitForTimeout(500);
  await expect(sheet).toBeVisible();
  expect(asked.filter((search) => search !== '?date=2026-06-10')).toEqual([]);
  await sheet.getByRole('button', { name: 'Plus tard' }).click();
  await expect(sheet).toBeHidden();
  await expect(day(page, 'Mercredi 10')).toBeVisible();
  await expect(letterAt(page, 1, 2)).toHaveValue('Q');
  await page.goBack();
  await expect(page).toHaveURL(/\/aide$/);
});

test('without a letter in it, the new grid of the day opens', async ({ page }) => {
  await openTheEveningBefore(page);
  await reloadAfterMidnight(page);
  await expect(day(page, 'Jeudi 11')).toBeVisible();
});
