// The document never scrolls and neither does the frame of a page, whose sky is taller than it: only `main` does.
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { settled } from './lib/play';

const slid = (page: Page) => page.evaluate(() => [document.scrollingElement!, document.querySelector('main')!.parentElement!].map((frame) => frame.scrollTop));

test('Tab through a page zoomed in a very short window leaves its frame in place', async ({ browser }) => {
  const page = await (await browser.newContext({ viewport: { width: 320, height: 140 } })).newPage();
  await answerWith(page, GUEST);
  await page.goto('/reglages');
  await settled(page);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await slid(page)).toEqual([0, 0]);
  }
  await page.context().close();
});

for (const path of ['/', '/reglages', '/sur-mesure']) {
  for (const [screen, viewport] of [['computer', { width: 1280, height: 400 }], ['phone', { width: 390, height: 420 }]] as const) {
    test(`bringing the last button of ${path} into view on a ${screen} leaves the frame in place`, async ({ browser }) => {
      const page = await (await browser.newContext({ viewport })).newPage();
      await answerWith(page, GUEST);
      await page.goto(path);
      await settled(page);
      await page.locator('main a, main button, main label').last().evaluate((el) => el.scrollIntoView({ block: 'center' }));
      expect(await slid(page)).toEqual([0, 0]);
      await page.context().close();
    });
  }
}
