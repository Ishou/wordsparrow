import { expect, test } from '@playwright/test';

import { settled } from './lib/play';

for (const route of ['/', '/grilles', '/reglages', '/abonnement']) {
  test(`the first Tab on ${route} offers to skip to the content`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a phone has no Tab key');
    await page.goto(route);
    await expect(page.getByRole('main')).toBeVisible();
    await settled(page);
    // Only a loaded page has its title, and the focus does not survive the end of the loading.
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Aller au contenu' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('main')).toBeFocused();
  });
}
