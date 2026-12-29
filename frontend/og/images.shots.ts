import { expect, test } from '@playwright/test';
import { OG_IMAGES, OG_SIZE } from '../src/ui/seo/ogImages';

test.use({ viewport: OG_SIZE, deviceScaleFactor: 1 });

for (const [name, { path }] of Object.entries(OG_IMAGES)) {
  test(name, async ({ page }) => {
    await page.goto(`/og/#${name}`);
    await expect(page.locator('[data-og-card]')).toBeVisible();
    await page.waitForLoadState('networkidle');
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: `public${path}`, animations: 'disabled' });
  });
}
