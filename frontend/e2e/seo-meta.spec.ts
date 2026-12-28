import { test, expect } from '@playwright/test';
import { INDEXABLE_ROUTES, SITE_BASE_URL } from '../src/ui/seo';

// Verifies that crawlers and link-preview bots that DON'T run JavaScript
// see the right per-route meta. The dev server has no prerendered pages,
// so this only runs on the built site (`E2E_BUILT_SITE=1`, as CI does).

test.describe('per-route SEO meta (JS disabled)', () => {
  test.skip(
    !process.env.E2E_BUILT_SITE,
    'the dev server has no prerendered pages; set E2E_BUILT_SITE=1',
  );
  test.use({ javaScriptEnabled: false });

  for (const route of INDEXABLE_ROUTES) {
    test(`${route.path} serves correct title + description`, async ({ page }) => {
      const response = await page.goto(route.path, { waitUntil: 'commit' });
      expect(response?.status()).toBe(200);

      const html = await page.content();
      expect(html).toContain(`<title>${route.title}</title>`);
      expect(html).toContain(`content="${route.description}"`);
      expect(html).toContain(`href="${SITE_BASE_URL}${route.path}"`);
      expect(html).toContain(`property="og:title"`);
    });
  }
});
