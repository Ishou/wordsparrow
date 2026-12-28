import { expect, test } from '@playwright/test';

import { openGrid, PHONE, tapCell, wordStart } from './lib/play';

for (const [device, use] of [['a computer', {}], ['a phone', PHONE]] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);

    test('letters typed over the open report stay out of the grid', async ({ page }) => {
      await openGrid(page);
      const cell = wordStart(page);
      await tapCell(cell);
      await expect(cell).toBeFocused();
      if (use === PHONE) await page.getByRole('button', { name: 'Options de la grille' }).click();
      await page.getByRole('button', { name: /^Signaler/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Signaler cette définition' });
      await expect(sheet.locator(':focus')).toHaveCount(1);
      await page.keyboard.type('ab');
      await sheet.getByRole('button', { name: 'Annuler' }).click();
      await expect(cell).toHaveValue('');
      await expect(cell).toBeFocused();
    });
  });
}
