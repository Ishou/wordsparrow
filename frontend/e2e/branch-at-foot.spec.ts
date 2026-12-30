import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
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

for (const [path, stays] of [['/sur-mesure', true], ['/join', true], ['/reglages', false], ['/abonnement', false]] as const) {
  test(`the branch ${stays ? 'is there with the first words' : 'never flashes under a page about to fill'}: ${path}`, async ({ page }) => {
    await page.addInitScript(() => {
      const seen: string[] = [];
      Object.assign(window, { seen });
      const look = () => {
        const svg = document.querySelector('main svg[viewBox="0 0 300 330"]');
        const shown = svg !== null && getComputedStyle(svg).display !== 'none' && svg.checkVisibility();
        // « Chargement… » is not the page yet.
        const words = document.querySelector('main > div > header + div > :not([role="status"])');
        if (words) seen.push(shown ? `shown ${getComputedStyle(svg).opacity}` : 'none');
        else if (shown) seen.push('under an empty page');
        requestAnimationFrame(look);
      };
      // The prerendered page may arrive in pieces, its words painted before the end of the file.
      document.addEventListener('readystatechange', () => requestAnimationFrame(look), { once: true });
    });
    await open(page, path, 390, 844);
    await page.waitForTimeout(800);
    const seen = await page.evaluate(() => [...new Set((window as unknown as { seen: string[] }).seen)]);
    expect(seen).toEqual([stays ? 'shown 1' : 'none']);
  });
}

for (const persona of ['beginner', 'subscriber'] as const) {
  for (const path of ['/grilles', '/grilles/a-finir', '/grilles/multijoueur', '/compte']) {
    test(`the branch never changes size nor leaves while ${path} fills, for ${persona}`, async ({ page }) => {
      await become(page, PERSONAS[persona], 'apresMidi');
      await page.addInitScript(() => {
        const widths: number[] = [];
        Object.assign(window, { widths });
        const look = () => {
          const width = Math.round(document.querySelector('main svg[viewBox="0 0 300 330"]')?.getBoundingClientRect().width ?? 0);
          if (width !== (widths.at(-1) ?? 0)) widths.push(width);
          requestAnimationFrame(look);
        };
        requestAnimationFrame(look);
        const send = window.fetch;
        window.fetch = async (...request) => {
          if (String(request[0] instanceof Request ? request[0].url : request[0]).includes('/v1/')) await new Promise((next) => setTimeout(next, 700));
          return send(...request);
        };
      });
      await page.setViewportSize({ width: 390, height: 664 });
      await page.goto(path);
      await page.waitForTimeout(2200);
      await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
      expect((await page.evaluate(() => (window as unknown as { widths: number[] }).widths)).length).toBeLessThan(2);
    });
  }
}
