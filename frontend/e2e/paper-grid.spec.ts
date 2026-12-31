import { expect, test } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { runAxe } from './lib/axeRun';
import { choose } from './lib/display';
import { settled } from './lib/play';

// The mocked site knows one sheet, number 12 (ADR-0136).
for (const [width, height] of [[320, 568], [390, 844], [1280, 800]] as const) {
  test(`a guest types the number of a sheet and gets its grid, then today’s, ${width} by ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await choose(page, 'largeText');
    await answerWith(page, GUEST);
    await page.goto('/papier');
    await settled(page);
    const field = page.getByRole('textbox', { name: 'Numéro de la feuille' });
    await expect(field).toHaveAttribute('inputmode', 'numeric');
    await expect(page.getByRole('button', { name: 'Ouvrir la grille' })).toBeInViewport({ ratio: 1 });
    await field.fill('12');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/papier\/12$/);

    const title = page.getByRole('heading', { level: 1, name: 'Grille papier n° 12' });
    await expect(title).toBeVisible();
    expect(await title.evaluate((h1) => h1.scrollWidth <= h1.clientWidth)).toBe(true);
    await settled(page);
    await page.getByRole('button', { name: 'Révéler', exact: true }).click();
    await page.getByRole('button', { name: 'Toute la grille' }).click();
    await page.getByRole('button', { name: 'Voir la solution' }).click();
    await expect(page.getByRole('link', { name: 'Jouer la grille du jour' })).toBeInViewport({ ratio: 1 });
  });
}

test('an unknown number says so, and is corrected in one press', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await answerWith(page, GUEST);
  await page.goto('/papier/99');
  await expect(page.getByRole('heading', { name: 'Numéro inconnu' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Jouer la grille du jour' })).toBeInViewport({ ratio: 1 });
  await runAxe(page, '/papier/99');
  await page.getByRole('button', { name: 'Corriger le numéro' }).click();
  await expect(page).toHaveURL(/\/papier$/);
});

test('the file of a sheet is asked for by its page alone', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (request) => { if (request.url().includes('grilles-papier')) asked.push(new URL(request.url()).pathname); });
  await answerWith(page, GUEST);
  for (const path of ['/', '/play', '/papier']) {
    await page.goto(path);
    await settled(page);
  }
  expect(asked).toEqual([]);
  await page.goto('/papier/12');
  await expect(page.getByRole('heading', { level: 1, name: 'Grille papier n° 12' })).toBeVisible();
  expect(asked).toEqual(['/grilles-papier/12.json']);
});
