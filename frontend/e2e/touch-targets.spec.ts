// A finger lands beside what it aims at: everything that can be pressed answers over 44 px, and no two rooms run into each other (ADR-0129 §8).
import { expect, test, type Page } from '@playwright/test';

import { PERSONAS, type Persona } from '../personas/personas';
import { become } from '../personas/seed';
import { answerWith, GUEST } from './lib/api';
import { startMultiplayerGame } from './lib/multiHelpers';
import { ANSWERS, GRID_ID, openGrid, settled, tapCell, wordStart } from './lib/play';
import { touchZones } from './lib/touch';

const ROUTES = [
  '/', '/grilles', '/grilles/en-cours', '/grilles/a-finir', '/grilles/multijoueur', '/reglages', '/compte', '/abonnement', '/sur-mesure', '/join',
  '/aide', '/a-propos', '/confidentialite', '/mentions-legales', '/conditions-abonnement', '/this-route-does-not-exist',
];
const GUEST_ROUTES = ['/', '/grilles', '/abonnement', '/connexion', '/sur-mesure', '/creer', '/a-plusieurs'];

// Too narrow by nature, and side by side without a gap between them.
const LETTER_KEYS = 'button[data-key=letter]';
const LETTERS_OF_THE_CLUE = '[role=group] [aria-hidden=true] > button';
// Cells have the size the whole grid leaves them; the close view is there for fingers.
const CELLS = '[data-cell-kind]';

async function expectRoom(page: Page, except = CELLS): Promise<void> {
  const zones = await touchZones(page, except);
  expect(zones.length).toBeGreaterThan(0);
  expect(zones.filter(({ answers, square, overlaps }) => Math.min(...answers) < 44 || square < 1 || overlaps.length > 0)).toEqual([]);
}

async function openAs(page: Page, persona: Persona, route: string): Promise<void> {
  await become(page, persona, 'apresMidi');
  await page.goto(route);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
  await settled(page);
}

for (const viewport of [{ width: 390, height: 664 }, { width: 360, height: 640 }, { width: 320, height: 568 }]) {
  test.describe(`room for a finger, ${viewport.width} px wide`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });

    for (const route of ROUTES) test(route, async ({ page }) => {
      await openAs(page, PERSONAS.subscriber, route);
      await expectRoom(page);
    });

    for (const route of GUEST_ROUTES) test(`${route}, as a guest`, async ({ page }) => {
      await openAs(page, PERSONAS.visitor, route);
      await expectRoom(page);
    });

    test('a question from the bottom of the page', async ({ page }) => {
      await openAs(page, PERSONAS.visitor, '/');
      await page.getByRole('button', { name: /Garde tes grilles/ }).tap();
      await expect(page.getByRole('dialog')).toBeVisible();
      await settled(page);
      await expectRoom(page);
    });

    test('a grid, its keys and its menu', async ({ page }) => {
      await openGrid(page);
      await tapCell(wordStart(page));
      await expectRoom(page, `${CELLS}, ${LETTER_KEYS}, ${LETTERS_OF_THE_CLUE}`);
      const narrow = (await touchZones(page, CELLS)).filter(({ drawn }) => drawn[0] < 40);
      // Half a pixel of rounding on each side of a gap.
      for (const { name, drawn, answers, nearest, overlaps } of narrow) {
        expect(answers[0], name).toBeGreaterThanOrEqual(drawn[0] + (nearest?.gap ?? 0) - 1);
        expect(answers[1], name).toBeGreaterThanOrEqual(44);
        expect(overlaps, name).toEqual([]);
      }
      await page.getByRole('button', { name: 'Options de la grille' }).tap();
      await expect(page.getByRole('dialog')).toBeVisible();
      await settled(page);
      await expectRoom(page);
      await page.getByRole('button', { name: /^Signaler/ }).tap();
      await expect(page.getByRole('dialog', { name: 'Signaler cette définition' })).toBeVisible();
      await settled(page);
      await expectRoom(page);
    });

    test('a finished grid', async ({ page }) => {
      await become(page, PERSONAS.subscriber, 'apresMidi');
      await page.addInitScript(
        ([grid, letters, cells]) => localStorage.setItem(`bliss.solo.grid.${localStorage.getItem('bliss.session.id')}.${grid}`, JSON.stringify({ e: letters, k: cells, s: 300 })),
        [GRID_ID, ANSWERS.flatMap(({ row, col, letter }) => [row, col, letter]), ANSWERS.flatMap(({ row, col }) => [row, col])] as const,
      );
      await page.goto('/play');
      await expect(page.getByRole('heading', { name: 'Ta grille a fleuri' })).toBeVisible();
      await expect(page.locator('[aria-busy="true"]')).toHaveCount(0);
      await settled(page);
      await expectRoom(page);
    });

    test('a shared game, from the waiting room to the grid', async ({ page }) => {
      await startMultiplayerGame(page, { stopBeforeStart: true });
      await settled(page);
      await expectRoom(page);
      await page.getByRole('button', { name: /^(Jouer|Lancer la partie)$/ }).tap();
      await page.waitForSelector(CELLS);
      await settled(page);
      await expectRoom(page, `${CELLS}, ${LETTER_KEYS}, ${LETTERS_OF_THE_CLUE}`);
    });
  });
}

test.describe('what lies over the keys', () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test('a lost connection leaves the last row of keys to the finger', async ({ page }) => {
    await startMultiplayerGame(page);
    await page.evaluate(() => {
      window.__gameWsTest__.setOutage(true);
      window.__gameWsTest__.dropAll();
    });
    await expect(page.getByTestId('connection-notice')).toBeVisible({ timeout: 10_000 });
    await tapCell(page.getByRole('textbox', { name: 'Ligne 1, colonne 2', exact: true }));
    const key = (await page.getByRole('button', { name: 'X', exact: true }).boundingBox())!;
    await page.touchscreen.tap(key.x + key.width / 2, key.y + key.height / 2);
    await expect(page.getByRole('textbox', { name: 'Ligne 1, colonne 2', exact: true })).toHaveValue('X');
  });

  test('a guest who taps « Vérifier » can sign in from there', async ({ page }) => {
    await answerWith(page, GUEST);
    await openGrid(page);
    const check = (await page.getByRole('button', { name: /Vérifier/ }).boundingBox())!;
    await page.touchscreen.tap(check.x + check.width / 2, check.y + check.height / 2);
    await expect(page.getByRole('dialog', { name: 'Connecte-toi pour vérifier ta grille' }).getByRole('link', { name: 'Continuer avec Google' })).toBeVisible();
  });
});

test.describe('a press', () => {
  test.use({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });

  test('just beside a button counts, even once the button has gone in', async ({ page }) => {
    await openAs(page, PERSONAS.visitor, '/compte');
    const signIn = page.getByRole('button', { name: 'Se connecter' });
    const { x, y, width, height } = (await signIn.boundingBox())!;
    await page.mouse.move(x + width + 3, y + height / 2);
    await page.mouse.down();
    await expect.poll(async () => (await signIn.boundingBox())!.width).toBeLessThan(width * 0.975);
    await page.mouse.up();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
