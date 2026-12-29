import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { settled } from './lib/play';

const branch = (page: Page) => page.getByRole('main').locator('svg[viewBox="0 0 300 330"]');

async function open(page: Page, path: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await answerWith(page, path === '/join' ? GUEST : signedIn({ capabilities: ['hint', 'grilles:generate'] }));
  await page.goto(path);
  await settled(page);
}

for (const [path, width, height] of [['/sur-mesure', 390, 844], ['/join', 360, 740], ['/join', 820, 1180]] as const) {
  test(`the branch stands under ${path} at ${width} × ${height}, clear of the last words, and adds no scrolling`, async ({ page }) => {
    await open(page, path, width, height);
    await expect(branch(page)).toBeVisible();
    const at = await branch(page).evaluate((svg) => {
      const main = svg.closest('main')!;
      const { top, bottom, left } = svg.getBoundingClientRect();
      const above = svg.parentElement!.previousElementSibling!.lastElementChild!.getBoundingClientRect().bottom;
      return { left, foot: main.getBoundingClientRect().bottom - bottom, gap: top - above, scrolls: main.scrollHeight - main.clientHeight };
    });
    expect(at).toMatchObject({ left: 0, foot: 0, scrolls: 0 });
    expect(at.gap).toBeGreaterThan(12);
  });
}

for (const [why, path, width, height] of [['a page that fills the screen', '/a-propos', 390, 844], ['too little room', '/sur-mesure', 390, 664], ['a computer, where it stands beside the page', '/join', 1280, 800]] as const) {
  test(`no branch under the page: ${why}`, async ({ page }) => {
    await open(page, path, width, height);
    await expect(branch(page)).toBeHidden();
  });
}
