import { expect, test } from '@playwright/test';

import { answerWith, signedIn } from './lib/api';
import { startMultiplayerGame } from './lib/multiHelpers';
import { settled } from './lib/play';

// Chrome empties a search field on Escape, which these fields are only for Android.
test('Escape does not empty a field of the player’s own words', async ({ page }) => {
  await answerWith(page, signedIn({ capabilities: ['grilles:all', 'grilles:generate'] }));
  await page.goto('/join');
  await settled(page);
  const code = page.getByRole('textbox', { name: /code/i });
  await code.pressSequentially('A2B');
  await page.keyboard.press('Escape');
  await expect(code).toHaveValue('A2B');

  await page.goto('/creer');
  await settled(page);
  for (const [name, typed] of [['Ton mot', 'Dragon'], ['Sa définition', 'Il crache du feu']] as const) {
    const field = page.getByRole('textbox', { name });
    await field.pressSequentially(typed);
    await page.keyboard.press('Escape');
    await expect(field).toHaveValue(typed);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(field).not.toHaveValue(typed);
  }
});

test('Escape still closes what holds the field', async ({ page }) => {
  await answerWith(page, signedIn({ capabilities: ['contribuer'] }));
  await page.goto('/reglages');
  await page.getByRole('button', { name: 'Modifier le pseudo' }).click();
  await page.getByRole('textbox', { name: 'Pseudo' }).fill('Zèbre');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Mésange 12' })).toBeVisible();

  await page.goto('/compte');
  await page.getByRole('button', { name: 'Effacer mes données' }).click();
  const pseudonym = page.getByRole('textbox', { name: 'Ton pseudo' });
  // The window hears Escape from its first frame on, when it takes the focus: a test can be earlier.
  await expect(pseudonym).toBeFocused();
  await pseudonym.fill('Mésange');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await page.goto('/contribuer');
  await page.getByTestId('band-edit-sens').click();
  await page.getByRole('combobox', { name: 'Sens' }).fill('saison');
  // The first closes the suggestions, the second the field.
  await page.keyboard.press('Escape');
  await expect(page.getByRole('combobox', { name: 'Sens' })).toHaveValue('saison');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('band-edit-sens')).toBeFocused();
});

test('Escape leaves the name in the waiting room as it was', async ({ page }) => {
  await answerWith(page, signedIn());
  await startMultiplayerGame(page, { stopBeforeStart: true });
  const change = page.getByRole('button', { name: 'Changer mon pseudo' });
  await change.click();
  const field = page.getByRole('textbox', { name: 'Ton pseudonyme' });
  const name = await field.inputValue();
  await field.fill('Zèbre');
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await change.click();
  await expect(field).toHaveValue(name);
});
