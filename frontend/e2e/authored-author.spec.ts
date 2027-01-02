// A grid made from a player's own words, from the first letter typed to its link (ADR-0132).
import { expect, test, type Page } from '@playwright/test';

import { answerNow, answerWith, GUEST, signedIn } from './lib/api';
import { checked, EXAMPLE, openAs } from './lib/authored';
import { PHONE } from './lib/play';

const SUBSCRIBER = signedIn({ displayName: 'Camille', capabilities: ['grilles:all', 'grilles:generate'] });
const PAIRS = [['Léa', 'La fêtée'], ['Dragon', 'Il crache du feu'], ['Judo', 'Sport du mercredi']] as const;

const create = (page: Page) => page.getByRole('button', { name: 'Créer ma grille' });
const word = (page: Page) => page.getByLabel('Ton mot');

async function write(page: Page, pairs: ReadonlyArray<readonly [string, string]>): Promise<void> {
  await word(page).focus();
  for (const [w, clue] of pairs) {
    await page.keyboard.type(w);
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Sa définition')).toBeFocused();
    await page.keyboard.type(clue);
    await page.keyboard.press('Enter');
    await expect(word(page)).toBeFocused();
  }
}

test.describe('the author', () => {
  test('writes with Enter alone, gets a grid without the picture moving, and goes back to where they came from', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await answerWith(page, SUBSCRIBER);
    await page.goto('/reglages');
    await page.goto('/creer');
    await expect(create(page)).toHaveAttribute('aria-disabled', 'true');
    await expect(create(page)).toHaveAccessibleDescription(/3 mots suffisent/);
    await write(page, PAIRS.slice(0, 1));
    await expect(create(page)).toHaveAccessibleDescription('encore 2 mots');
    await expect(page.getByRole('status').filter({ hasText: 'Léa ajouté, il en manque 2' })).toBeAttached();
    // Pressed too soon, it leads back to the word that is missing.
    await create(page).click({ force: true });
    await expect(word(page)).toBeFocused();
    await write(page, PAIRS.slice(1));

    // A closed page loses nothing.
    await page.reload();
    await expect(page.getByRole('button', { name: /^Enlever/ })).toHaveCount(3);
    await answerNow(page, [{ method: 'post', path: '/v1/puzzles/authored', lateMs: 1500 }]);
    await create(page).click();
    const top = () => page.locator('[data-after]').evaluate((after) => after.previousElementSibling!.getBoundingClientRect().top);
    await expect(page.getByRole('heading', { name: 'Ta grille arrive' })).toBeVisible();
    const waiting = await top();
    await expect(page.getByRole('heading', { name: 'Ta grille est prête' })).toBeVisible({ timeout: 10_000 });
    expect(await top()).toBe(waiting);
    await expect(page).toHaveURL(/\/mes-grilles\/[0-9a-f-]{36}$/);
    await page.goBack();
    await expect(page).toHaveURL('/reglages');
  });

  test('is told when a started pair would be left behind', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/creer');
    await write(page, PAIRS);
    await page.keyboard.type('Médor');
    await create(page).click();
    await expect(page.getByText('Il manque la définition.')).toBeVisible();
    await expect(page).toHaveURL('/creer');
  });

  test('goes on without the words that do not fit', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/creer');
    await write(page, [...PAIRS, ['Médor', 'Chien de Léa']]);
    await answerNow(page, [{ method: 'post', path: '/v1/puzzles/authored', status: 422, body: { type: 'x', title: 'x', status: 422, leftOutEntryIndexes: [3] } }]);
    await create(page).click();
    const sheet = page.getByRole('dialog', { name: '1 mot n’a pas trouvé sa place' });
    await checked(page, 'words that do not fit', sheet);
    await sheet.getByRole('button', { name: 'Changer mes mots' }).click();
    await expect(page.getByRole('button', { name: /^Changer Médor/ })).toContainText('Sans place');
    await answerNow(page, [{ method: 'post', path: '/v1/puzzles/authored', pending: true }]);
    await create(page).click();
    await checked(page, 'grid being made', page.getByRole('heading', { name: 'Ta grille arrive' }));
  });

  test('writes another grid from the list that told the first one is made', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/creer');
    await write(page, PAIRS);
    await answerNow(page, [{ method: 'post', path: '/v1/puzzles/authored', lateMs: 3000 }]);
    await create(page).click();
    await expect(page.getByRole('heading', { name: 'Ta grille arrive' })).toBeVisible();
    await page.evaluate(() => { window.history.pushState({}, '', '/mes-grilles'); window.dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByText('Ta grille se prépare')).toBeVisible();
    await answerNow(page, [{ path: '/v1/puzzles/authored', status: 500 }]);
    await expect(page.getByRole('link', { name: /^Léa, Dragon, Judo/ })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('link', { name: 'Compose ta grille' }).click();
    await expect(word(page)).toBeVisible();
    await expect(page).toHaveURL('/creer');
  });

  test('finds a grid again, starts from its words, and deletes it', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/mes-grilles');
    await checked(page, 'list of grids', page.getByRole('link', { name: /Léa, Licorne/ }));
    await page.getByRole('link', { name: /Léa, Licorne/ }).click();
    await checked(page, 'made grid', page.getByRole('heading', { name: 'Ta grille est prête' }));
    await page.getByRole('button', { name: 'Reprendre mes mots' }).click();
    await expect(page.getByRole('button', { name: /^Enlever/ })).toHaveCount(6);
    await page.goBack();
    await page.getByRole('button', { name: 'Supprimer' }).click();
    const sheet = page.getByRole('alertdialog');
    await expect(sheet).toContainText('Son lien ne marchera plus');
    await sheet.getByRole('button', { name: 'Supprimer' }).click();
    await expect(page.getByText('Aucune grille pour l’instant')).toBeVisible();
    await expect(page.getByRole('main')).toBeFocused();
    await page.goto('/mes-grilles/0190e3a4-7a2c-7c9e-8f13-00000000dead');
    await expect(page.getByText('Elle a peut-être été supprimée.')).toBeVisible();
  });

  for (const width of [320, 390, 768, 1280]) for (const theme of ['apresMidi', 'nuit']) {
    test(`names a grid with the keyboard alone, and nothing moves, ${width} px, ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.addInitScript((value) => localStorage.setItem('wordsparrow.theme', value), theme);
      await openAs(page, SUBSCRIBER, `/mes-grilles/${EXAMPLE}`);
      const give = page.getByRole('button', { name: 'Donner un nom' });
      await checked(page, 'made grid without a name', give);
      const places = () => Promise.all([page.locator('[data-after]'), page.getByRole('link', { name: 'Jouer ma grille' })].map((it) => it.evaluate((el) => (el.hasAttribute('data-after') ? el.previousElementSibling! : el).getBoundingClientRect().top - el.closest('main')!.querySelector('[data-after]')!.parentElement!.getBoundingClientRect().top)));
      await give.focus();
      const before = await places();
      await page.keyboard.press('Enter');
      const field = page.getByRole('textbox', { name: 'Le nom de ta grille' });
      await expect(field).toBeFocused();
      await checked(page, 'name of a grid', field);
      await page.keyboard.type('a'.repeat(41));
      await page.keyboard.press('Enter');
      await checked(page, 'name too long', page.getByRole('alert'));
      await page.keyboard.press('ControlOrMeta+a');
      await page.keyboard.type('Les 60 ans de Maman');
      await page.keyboard.press('Enter');
      await expect(page.getByRole('heading', { name: 'Les 60 ans de Maman' })).toBeVisible();
      await expect(page.getByRole('button', { name: 'Changer le nom' })).toBeFocused();
      await checked(page, 'made grid with a name', page.getByRole('heading', { name: 'Les 60 ans de Maman' }));
      expect(await places()).toEqual(before);
      await page.keyboard.press('Enter');
      await field.press('Escape');
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await page.getByRole('button', { name: 'Retour' }).or(page.getByRole('link', { name: 'Retour' })).first().click();
      await checked(page, 'list with a name', page.getByRole('link', { name: /^Les 60 ans de Maman/ }));
    });
  }

  test('is the only one to see that page', async ({ page }) => {
    await openAs(page, [...GUEST, { path: '/v1/puzzles/authored', status: 401 }], `/mes-grilles/${EXAMPLE}`);
    await expect(page).toHaveURL(`/pour-toi/${EXAMPLE}`);
    await page.goto('/mes-grilles');
    await checked(page, 'list of grids of a guest', page.getByRole('button', { name: 'Se connecter' }));
  });

  test('does not leave the words on the screen for the next player', async ({ page }) => {
    await openAs(page, SUBSCRIBER, `/mes-grilles/${EXAMPLE}`);
    await expect(page.getByRole('heading', { name: 'Ta grille est prête' })).toBeVisible();
    await page.getByRole('button', { name: 'Retour' }).or(page.getByRole('link', { name: 'Retour' })).first().click();
    await expect(page).toHaveURL('/mes-grilles');
    await answerNow(page, [{ path: '/v1/puzzles/authored', status: 401, lateMs: 1_000 }]);
    await page.evaluate((path) => { window.history.pushState({}, '', path); window.dispatchEvent(new PopStateEvent('popstate')); }, `/mes-grilles/${EXAMPLE}`);
    await expect(page.getByText('Ouverture de la grille')).toBeVisible();
    await expect(page).toHaveURL(`/pour-toi/${EXAMPLE}`);
  });
});

test.describe('every screen of the author, on a phone', () => {
  test.use(PHONE);
  for (const theme of ['apresMidi', 'nuit']) {
    test(`writing, ${theme}`, async ({ page }) => {
      await page.addInitScript((value) => localStorage.setItem('wordsparrow.theme', value), theme);
      await openAs(page, SUBSCRIBER, '/creer');
      await checked(page, `empty, ${theme}`, word(page));
      await write(page, PAIRS);
      await page.keyboard.type('noel2');
      await checked(page, `three words, ${theme}`, page.getByText('Pas de chiffre'));
    });
  }
  test('a made grid, on the narrowest one', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await openAs(page, SUBSCRIBER, `/mes-grilles/${EXAMPLE}`);
    await checked(page, 'made grid, 320 px', page.getByRole('button', { name: 'Reprendre mes mots' }));
  });
  // With the room of the arrow taken away, these words need a second line.
  test('the row of a grid keeps its height once it is made', async ({ page }) => {
    await openAs(page, SUBSCRIBER, '/creer');
    await write(page, [...PAIRS, ['Médor', 'Chien de Léa'], ['Noémi', 'Sa sœur']]);
    await answerNow(page, [{ method: 'post', path: '/v1/puzzles/authored', lateMs: 3000 }]);
    await create(page).click();
    await expect(page.getByRole('heading', { name: 'Ta grille arrive' })).toBeVisible();
    await page.evaluate(() => { window.history.pushState({}, '', '/mes-grilles'); window.dispatchEvent(new PopStateEvent('popstate')); });
    const row = page.getByRole('listitem').first();
    await expect(row).toContainText('Ta grille se prépare');
    const { height } = (await row.boundingBox())!;
    await expect(row.getByRole('link', { name: /^Léa, Dragon, Judo, Médor, Noémi/ })).toBeVisible({ timeout: 10_000 });
    expect((await row.boundingBox())!.height).toBe(height);
  });
  test('without the subscription', async ({ page }) => {
    await openAs(page, GUEST, '/creer');
    await checked(page, 'offer', page.getByRole('link', { name: 'Voir l’abonnement' }));
  });
});
