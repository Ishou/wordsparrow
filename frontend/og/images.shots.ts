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

// A phone cuts its own corners and iOS fills what is transparent: both take the drawing without corners.
const ICONS = [
  { drawing: 'maskable', size: 180, file: 'icon-180-v2' },
  { drawing: 'any', size: 192, file: 'icon-192-v2' },
  { drawing: 'any', size: 512, file: 'icon-512-v2' },
  { drawing: 'maskable', size: 512, file: 'icon-maskable-512-v2' },
  { drawing: 'monochrome', size: 512, file: 'icon-monochrome-512-v2' },
] as const;
for (const { drawing, size, file } of ICONS) {
  test(file, async ({ page }) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${await readFile(`og/icons/${drawing}.svg`, 'utf8')}`);
    await page.screenshot({ path: `public/${file}.png`, omitBackground: true });
  });
}
