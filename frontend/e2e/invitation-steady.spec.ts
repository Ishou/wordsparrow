// The code of a game comes with the connection: its card is there before, and nothing moves when it arrives or when the connection is cut.
import { expect, test, type Page } from '@playwright/test';

import { createGame } from './lib/multiHelpers';
import { settled } from './lib/play';

const watchFrame = (page: Page) => page.evaluate(() => {
  const seen = new Set<string>();
  Object.assign(window, { __frames__: seen });
  const look = () => {
    seen.add([...document.querySelectorAll('main section, main ul, main button')].map((el, i) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      return `${i} ${el.tagName} ${[x, y, width, height].map((n) => n.toFixed(1)).join(' ')} ${getComputedStyle(el).backgroundColor}`;
    }).join('\n'));
    requestAnimationFrame(look);
  };
  look();
});
const frames = (page: Page) => page.evaluate(() => [...(window as unknown as { __frames__: Set<string> }).__frames__]);
const outage = (page: Page, off: boolean) => page.evaluate((now) => { __gameWsTest__.setOutage(now); if (now) __gameWsTest__.dropAll(); }, off);

for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
  test.describe(`${viewport.width} px wide`, () => {
    test.use({ viewport });

    test('the invitation of a waiting room holds its place until the code comes, and through a cut', async ({ page }) => {
      await page.goto('/');
      await page.waitForFunction(() => window.__gameWsTest__ !== undefined);
      await outage(page, true);
      await settled(page);
      await createGame(page);
      const copy = page.getByRole('button', { name: /^(Copier|Partager) le lien/ });
      await expect(copy).toBeDisabled();
      await settled(page);
      await watchFrame(page);
      await outage(page, false);
      await expect(copy).toBeEnabled({ timeout: 20_000 });
      await page.getByRole('button', { name: 'Afficher le code' }).click();
      const code = page.getByText(/^[A-HJKM-NP-Z2-9]{6}$/);
      await expect(code).toBeVisible();
      const told = await code.textContent();
      await outage(page, true);
      await expect(page.getByText('Toi, connexion…')).toBeVisible();
      await expect(copy).toBeEnabled();
      await outage(page, false);
      await expect(page.getByText('Toi', { exact: true })).toBeVisible({ timeout: 20_000 });
      await expect(code).toHaveText(told!);
      await settled(page);
      expect(await frames(page)).toHaveLength(1);
    });
  });
}
