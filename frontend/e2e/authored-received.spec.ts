// A grid someone made for a friend, opened from its link (ADR-0132).
import { expect, test } from '@playwright/test';

import made from '../src/infrastructure/mocks/fixtures/authored.json' with { type: 'json' };
import { GUEST } from './lib/api';
import { checked, EXAMPLE, openAs } from './lib/authored';

const REMOVED = '0190e3a4-7a2c-7c9e-8f13-00000000dead';

test.describe('the player who gets the link', () => {
  test('sees whose grid it is, plays without an account and tells its author', async ({ page }) => {
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await expect(page.getByRole('heading', { name: 'Camille t’a fait une grille' })).toBeVisible();
    await checked(page, 'received grid');
    expect(await page.title()).not.toContain('Camille');
    const robots = await page.locator('meta[name=robots]').evaluateAll((tags) => tags.map((tag) => tag.getAttribute('content')));
    expect(robots).not.toEqual([]);
    expect(robots.filter((content) => !content?.includes('noindex'))).toEqual([]);
    await page.getByRole('button', { name: 'Jouer' }).click();
    const cells = made.cells.filter((c) => c.kind === 'letter');
    await page.evaluate(({ id, all }) => {
      const player = localStorage.getItem('bliss.session.id');
      localStorage.setItem(`bliss.solo.grid.${player}.${id}`, JSON.stringify({ e: all.flatMap((c) => [c.position.row, c.position.column, c.letter]), k: [], s: 60 }));
    }, { id: EXAMPLE, all: cells.slice(1) as { position: { row: number; column: number }; letter: string }[] });
    await page.reload();
    const first = cells[0] as { position: { row: number; column: number }; letter: string };
    const last = page.getByRole('textbox', { name: `Ligne ${first.position.row + 1}, colonne ${first.position.column + 1}`, exact: true });
    await last.focus();
    await page.keyboard.press(first.letter);
    await expect(page.getByRole('button', { name: 'Le dire à Camille' })).toBeVisible({ timeout: 15_000 });
    await checked(page, 'finished received grid');
  });

  test('reports the grid, and never one of its clues', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await page.getByRole('button', { name: 'Jouer' }).click();
    const menu = page.getByRole('button', { name: 'Options de la grille' });
    if (await menu.isVisible()) await menu.click();
    await page.getByRole('button', { name: /^Signaler/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Signaler cette grille' });
    await expect(sheet.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
    await sheet.getByLabel('Une insulte').check();
    await checked(page, 'report of a grid');
    await sheet.getByRole('button', { name: 'Envoyer' }).click();
    await expect(sheet).toBeHidden();
    expect(asked.filter((url) => url.includes('/v1/survey'))).toEqual([]);
  });

  for (const [why, id] of [['is gone', REMOVED], ['was made by no player', '0190e3a4-7a2c-7c9e-8f13-000000000002']] as const) {
    test(`is told to ask for the link again when the grid ${why}`, async ({ page }) => {
      await openAs(page, GUEST, `/pour-toi/${id}`);
      await expect(page.getByRole('heading', { name: 'Grille introuvable' })).toBeVisible();
      await expect(page.getByText('Redemande le lien')).toBeVisible();
      await checked(page, 'grid that is gone');
    });
  }

  test('waits without a branch that would not stay', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openAs(page, [...GUEST, { path: `/v1/puzzles/${EXAMPLE}`, pending: true }], `/pour-toi/${EXAMPLE}`);
    await expect(page.getByRole('heading', { name: 'Quelqu’un t’a fait une grille' })).toBeVisible();
    await expect(page.getByRole('main').locator('svg[viewBox="0 0 300 330"]')).toBeHidden();
  });
});
