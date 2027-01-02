import { expect, test, type Page } from '@playwright/test';

import { answerWith, signedIn } from './lib/api';
import { openGrid, PHONE, tapCell, wordStart } from './lib/play';

// No browser shows a phone's keyboard in a test: the part of the screen left in sight is told as a phone tells it.
const withKeyboard = (page: Page) => page.addInitScript(() => {
  let taken = 0;
  Object.defineProperty(visualViewport, 'height', { get: () => innerHeight - taken });
  Object.assign(window, { keyboard: (height: number) => { taken = height; visualViewport!.dispatchEvent(new Event('resize')); } });
});
const keyboard = (page: Page, height: number) => page.evaluate(async (to) => {
  (window as unknown as { keyboard: (height: number) => void }).keyboard(to);
  await new Promise(requestAnimationFrame);
  await Promise.all(document.getAnimations().filter((motion) => motion.effect?.getComputedTiming().iterations !== Infinity).map((motion) => motion.finished.catch(() => null)));
}, height);

for (const [width, height, taken] of [[390, 844, 320], [320, 568, 260]] as const) {
  test.describe(`on a phone of ${width} px`, () => {
    test.use({ ...PHONE, viewport: { width, height } });

    test('the field of a sheet stays in sight above the keyboard', async ({ page }) => {
      await withKeyboard(page);
      await answerWith(page, signedIn({ capabilities: ['admin:signalements'] }));
      await openGrid(page);
      await tapCell(wordStart(page));
      await page.getByRole('button', { name: 'Options de la grille' }).click();
      await page.getByRole('button', { name: /^Corriger/ }).click();
      const sheet = page.getByRole('dialog', { name: 'Corriger la définition' });
      const words = sheet.getByRole('textbox');
      await expect(words).toBeFocused();
      const bottom = async () => { const box = (await sheet.boundingBox())!; return Math.round(box.y + box.height); };
      await keyboard(page, taken);
      expect(await bottom()).toBe(height - taken);
      expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(0);
      const field = (await words.boundingBox())!;
      expect(field.y).toBeGreaterThanOrEqual((await sheet.boundingBox())!.y);
      expect(field.y + field.height).toBeLessThanOrEqual(height - taken);
      await keyboard(page, 0);
      expect(await bottom()).toBe(height);
    });
  });
}
