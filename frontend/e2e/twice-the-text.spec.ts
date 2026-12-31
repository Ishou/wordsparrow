// The text twice as large, as a phone or a browser can set it alone (WCAG 1.4.4).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { settled } from './lib/play';

const twice = (page: Page) => page.evaluate(() => {
  const all = [...document.body.querySelectorAll<HTMLElement>('*')].map((el) => [el, parseFloat(getComputedStyle(el).fontSize), parseFloat(getComputedStyle(el).lineHeight)] as const);
  for (const [el, size, line] of all) Object.assign(el.style, { fontSize: `${size * 2}px`, ...(line && { lineHeight: `${line * 2}px` }) });
});

for (const width of [320, 390]) {
  for (const [who, answers] of [['a guest', GUEST], ['a signed-in player', signedIn()]] as const) {
    test(`the home keeps the way to one’s space on the screen, ${who}, ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 844 });
      await answerWith(page, answers);
      await page.goto('/');
      await settled(page);
      await twice(page);
      const box = (await page.getByRole('link', { name: /^Ton espace/ }).boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      expect(await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth)).toBeLessThanOrEqual(0);
    });
  }

  test(`no ambience is named over another, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await answerWith(page, GUEST);
    await page.goto('/reglages');
    await settled(page);
    const places = () => page.getByRole('radiogroup', { name: 'Ambiance' }).locator('label').evaluateAll((labels) => labels.slice(1).map((label) => {
      const words = document.createRange();
      words.selectNodeContents(label.lastChild!);
      const { left, right, top } = words.getBoundingClientRect();
      return { left, right, top: Math.round(top) };
    }));
    const usual = await places();
    expect(usual).toHaveLength(4);
    expect(new Set(usual.map(({ top }) => top)).size).toBe(1);
    await twice(page);
    const names = await places();
    for (const [i, name] of names.entries()) {
      expect(name.right).toBeLessThanOrEqual(width);
      for (const other of names.slice(i + 1)) if (other.top === name.top) expect(name.right).toBeLessThanOrEqual(other.left);
    }
  });
}
