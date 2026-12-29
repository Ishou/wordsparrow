import { readFile } from 'node:fs/promises';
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

// A phone cuts its own corners: the background fills the square and the bird stays clear of the edge.
for (const size of [180, 192, 512]) {
  test(`icon ${size}`, async ({ page }) => {
    await page.setViewportSize({ width: size, height: size });
    const drawing = (await readFile('public/favicon.svg', 'utf8')).replace('rx="11.28"', '').replace('scale(0.86)', 'scale(0.76)');
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${drawing}`);
    await page.screenshot({ path: `public/icon-${size}.png` });
  });
}
