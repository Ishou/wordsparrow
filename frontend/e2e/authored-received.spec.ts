// A grid someone made for a friend, opened from its link (ADR-0132).
import { expect, test } from '@playwright/test';

import made from '../src/infrastructure/mocks/fixtures/authored.json' with { type: 'json' };
import { GUEST } from './lib/api';
import { checked, EXAMPLE, openAs } from './lib/authored';
import { runAxe } from './lib/axeRun';
import { atNight, choose } from './lib/display';
import { boxOf, clueCard, drawn, gridView, PHONE, settled } from './lib/play';

const REMOVED = '0190e3a4-7a2c-7c9e-8f13-00000000dead';

const AUTHORS = ['La fêtée', 'Avec 8 bougies'];
const signed = (authorName: string, name?: string) => {
  const cells = made.cells.map((cell, i) => (cell.kind === 'definition' ? { ...cell, clueId: `clue-${i}` } : cell));
  const authorClueIds = cells.flatMap((cell) => ('clueId' in cell && AUTHORS.includes(cell.text!) ? [cell.clueId] : []));
  return { ...made, id: EXAMPLE, title: 'Grille', language: 'fr', hintsAllowed: 0, hintsRemaining: 0, cells, authored: { authorName, authorClueIds, name } };
};

test.describe('the player who gets the link', () => {
  test('sees whose grid it is, plays without an account and tells its author', async ({ page }) => {
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await checked(page, 'received grid', page.getByRole('heading', { name: 'Camille t’a fait une grille' }));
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
    await checked(page, 'finished received grid', page.getByRole('button', { name: 'Le dire à Camille' }));
  });

  for (const [width, largeText] of [[390, false], [320, true]] as const) {
    test(`reads the rules before playing, and comes back, at ${width} px${largeText ? ' with large text' : ''}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      if (largeText) await choose(page, 'largeText');
      await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
      const [rules, report] = [page.getByRole('link', { name: 'Comment on joue', exact: true }), page.getByRole('button', { name: 'Signaler cette grille' })];
      await checked(page, `received grid at ${width} px`, rules);
      const [left, right] = [await boxOf(rules), await boxOf(report)];
      if (!largeText) expect(left.y).toBe(right.y);
      for (const { x, width: w, height } of [left, right]) {
        expect(height).toBe(44);
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + w).toBeLessThanOrEqual(width);
      }
      await rules.click();
      await expect(page).toHaveURL(/\/aide$/);
      await page.getByRole('button', { name: 'Retour' }).or(page.getByRole('link', { name: 'Retour' })).click();
      await expect(page.getByRole('heading', { name: 'Camille t’a fait une grille' })).toBeVisible();
    });
  }

  for (const width of [320, 390, 768, 1280]) for (const name of ['Léa', 'Les 60 ans de Maman', 'Une grille pour les dix ans de Capucine']) {
    test(`reads « ${name} » where the page waited, at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      if (width === 390) await atNight(page);
      await openAs(page, [...GUEST, { path: `/v1/puzzles/${EXAMPLE}`, body: signed('Camille', name), lateMs: 2000 }], `/pour-toi/${EXAMPLE}`);
      const picture = () => page.locator('[data-after]').evaluate((after) => {
        const { top, height } = after.previousElementSibling!.getBoundingClientRect();
        return { title: document.querySelector('h1')?.textContent, drawn: height > 0, top };
      });
      await expect(page.getByRole('heading', { name: 'Quelqu’un t’a fait une grille' })).toBeVisible();
      await drawn(page);
      await page.evaluate(() => document.fonts.ready);
      const waiting = await picture();
      expect(waiting).toMatchObject({ title: 'Quelqu’un t’a fait une grille', drawn: true });
      await expect(page.getByRole('heading', { level: 1 })).toHaveText(name);
      await checked(page, `received grid with a name, ${width} px`, page.getByText('Camille t’a fait une grille'));
      expect(await picture()).toEqual({ ...waiting, title: name });
      expect(await page.title()).not.toContain(name);
    });
  }

  test('finds the grid on the home once a letter is in it', async ({ page }) => {
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await page.getByRole('button', { name: 'Jouer' }).click();
    const first = made.cells.find((c) => c.kind === 'letter') as { position: { row: number; column: number } };
    await page.getByRole('textbox', { name: `Ligne ${first.position.row + 1}, colonne ${first.position.column + 1}`, exact: true }).focus();
    await page.keyboard.press('A');
    const kept = () => page.evaluate(() => localStorage.getItem('wordsparrow.home') ?? '');
    await expect.poll(kept).toContain(EXAMPLE);
    expect(await kept()).not.toContain('Camille');
    await page.goto('/');
    const card = page.getByRole('link', { name: /^Grille reçue/ });
    await checked(page, 'home with a received grid', card);
    await card.click();
    await expect(page).toHaveURL(new RegExp(`/pour-toi/${EXAMPLE}$`));
    await expect(page.getByRole('heading', { name: 'Signée Camille' })).toBeAttached();
  });

  test('reports the grid, and never one of its clues', async ({ page }) => {
    const asked: string[] = [];
    page.on('request', (r) => asked.push(r.url()));
    await openAs(page, GUEST, `/pour-toi/${EXAMPLE}`);
    await page.getByRole('button', { name: 'Jouer' }).click();
    await page.getByRole('button', { name: /^Signaler/ }).click();
    const sheet = page.getByRole('dialog', { name: 'Signaler cette grille' });
    await expect(sheet.getByRole('button', { name: 'Envoyer' })).toBeDisabled();
    await sheet.getByLabel('Une insulte').check();
    await checked(page, 'report of a grid', sheet);
    await sheet.getByRole('button', { name: 'Envoyer' }).click();
    await expect(sheet).toBeHidden();
    expect(asked.filter((url) => url.includes('/v1/survey'))).toEqual([]);
  });

  for (const [why, id] of [['is gone', REMOVED], ['was made by no player', '0190e3a4-7a2c-7c9e-8f13-000000000002']] as const) {
    test(`is told to ask for the link again when the grid ${why}`, async ({ page }) => {
      await openAs(page, GUEST, `/pour-toi/${id}`);
      await expect(page.getByRole('heading', { name: 'Grille introuvable' })).toBeVisible();
      await checked(page, 'grid that is gone', page.getByText('Redemande le lien'));
    });
  }

  for (const [size, viewport] of [['small phone', { width: 320, height: 640 }], ['phone', PHONE.viewport], ['computer', { width: 1280, height: 800 }]] as const) {
    for (const theme of ['apresMidi', 'nuit']) {
      test.describe(`on a ${size}, ${theme}`, () => {
        test.use(size === 'computer' ? { viewport } : { ...PHONE, viewport });

        test('is told which words the author chose, and nothing moves for it', async ({ page }) => {
          await page.addInitScript((chosen) => localStorage.setItem('wordsparrow.theme', chosen), theme);
          await openAs(page, [...GUEST, { path: `/v1/puzzles/${EXAMPLE}`, body: signed('Maximilienne-Alexandra de La Rochefoucauld') }], `/pour-toi/${EXAMPLE}?jouer=true`);
          const card = clueCard(page);
          const chosen = card.getByText('Mot signé Maximilienne-Alexandra de La Rochefoucauld');
          await expect(card).toBeVisible();
          await settled(page);
          const places = new Set<string>();
          const told: boolean[] = [];
          for (let i = 0; i < made.cells.filter((c) => c.kind === 'definition').length; i++) {
            const mine = await chosen.count() === 1;
            told.push(mine);
            const boxes = await Promise.all([card, gridView(page)].map((it) => it.boundingBox()));
            places.add(JSON.stringify(boxes));
            if (mine) {
              const [tag, around] = [(await chosen.boundingBox())!, boxes[0]!];
              if (size !== 'computer') expect(tag.y, 'nothing of the grid is under it').toBeGreaterThanOrEqual(boxes[1]!.y + boxes[1]!.height);
              else expect(tag.x).toBe(around.x + 16);
              expect(await chosen.evaluate((it) => { const { x, y, width, height } = it.getBoundingClientRect(); return document.elementFromPoint(x + width / 2, y + height / 2) === it; }), 'takes no press').toBe(false);
              expect(tag.x >= around.x && tag.x + tag.width <= around.x + around.width).toBe(true);
              if (told.filter(Boolean).length === 1) await runAxe(page, 'clue of the author');
            }
            const before = await card.innerText();
            await card.getByRole('button', { name: 'Définition suivante' }).click();
            await expect.poll(() => card.innerText()).not.toBe(before);
          }
          expect(told.filter(Boolean)).toHaveLength(AUTHORS.length);
          expect([...places]).toHaveLength(1);
        });
      });
    }
  }
});
