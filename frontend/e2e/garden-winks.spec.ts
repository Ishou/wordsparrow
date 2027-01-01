// The house and the stream of the garden answer a touch, and never take a press from the page (ADR-0129 « Motion »).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { boxOf, PHONE, settled } from './lib/play';

async function open(page: Page): Promise<void> {
  await answerWith(page, GUEST);
  await page.addInitScript(() => { localStorage.setItem('wordsparrow.theme', 'nuit'); });
  await page.goto('/');
  await settled(page);
}
async function touch(page: Page, spot: 'house' | 'stream'): Promise<void> {
  const { x, y, width, height } = await boxOf(page.locator(`[data-spot=${spot}]:visible`).first());
  await page.mouse.click(x + width / 2, y + height / 2);
}
const sizeOf = (page: Page) => page.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('main')!.scrollHeight]);

for (const [where, use] of [['phone', PHONE], ['computer', { viewport: { width: 1280, height: 800 } }]] as const) {
  test.describe(where, () => {
    test.use(use);
    for (const [spot, part] of [['house', 'parent'], ['stream', 'boat']] as const) {
      test(`a touch on the ${spot} shows the ${part}, which goes away by itself`, async ({ page }) => {
        await open(page);
        const size = await sizeOf(page);
        const moving = page.locator('[data-move]');
        await expect(moving).toHaveCount(0);
        await touch(page, spot);
        await expect(page.locator(`[data-move=${part}]`)).toHaveCount(1);
        expect(await sizeOf(page)).toEqual(size);
        await expect(page).toHaveURL(/\/$/);
        await expect(moving).toHaveCount(0, { timeout: 15_000 });
      });
    }

    test('with less motion, the picture stands still', async ({ page }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(page);
      await touch(page, 'house');
      await expect(page.locator('[data-move=parent]')).toHaveCount(1);
      expect(await page.evaluate(() => document.getAnimations().filter(({ effect }) => (effect as KeyframeEffect).target?.matches('[data-move]')).length)).toBe(0);
      await expect(page.locator('[data-move]')).toHaveCount(0);
    });
  });
}
