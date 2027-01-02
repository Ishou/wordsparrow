// The text twice as large, as a phone or a browser can set it alone (WCAG 1.4.4).
import { expect, test, type Page } from '@playwright/test';

import made from '../src/infrastructure/mocks/fixtures/authored.json' with { type: 'json' };
import { EXAMPLE, openAs } from './lib/authored';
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

for (const width of [320, 390]) {
  test(`the name of a grid is written and kept on the screen, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openAs(page, signedIn({ capabilities: ['grilles:all', 'grilles:generate'] }), `/mes-grilles/${EXAMPLE}`);
    await page.getByRole('button', { name: 'Donner un nom' }).click();
    const sheet = page.getByRole('dialog');
    await expect(sheet.getByRole('textbox')).toBeFocused();
    await twice(page);
    for (const it of [sheet.getByRole('textbox'), ...(await sheet.getByRole('button').all())]) {
      const box = (await it.boundingBox())!;
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
    }
  });

  test(`the long name of a grid stays whole, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    const name = 'Anticonstitutionnellement et vôtre, Léa!';
    const cells = made.cells.map((cell, i) => (cell.kind === 'definition' ? { ...cell, clueId: `clue-${i}` } : cell));
    await answerWith(page, [...GUEST, { path: `/v1/puzzles/${EXAMPLE}`, body: { ...made, id: EXAMPLE, title: 'Grille', language: 'fr', hintsAllowed: 0, hintsRemaining: 0, cells, authored: { authorName: 'Camille', authorClueIds: [], name } } }]);
    await page.goto(`/pour-toi/${EXAMPLE}`);
    const title = page.getByRole('heading', { name });
    await expect(title).toBeVisible();
    await settled(page);
    await twice(page);
    const author = page.getByText('Camille t’a fait une grille');
    const [words, signature, picture] = [(await title.boundingBox())!, (await author.boundingBox())!, await page.locator('[data-after]').evaluate((after) => after.previousElementSibling!.getBoundingClientRect().top)];
    expect(words.x).toBeGreaterThanOrEqual(0);
    expect(await title.evaluate((h1) => h1.scrollWidth - h1.clientWidth)).toBeLessThanOrEqual(0);
    expect(words.y + words.height).toBeLessThanOrEqual(signature.y);
    expect(signature.y + signature.height).toBeLessThanOrEqual(picture);
  });
}

for (const width of [320, 390]) for (const path of ['/grilles', '/connexion', '/abonnement', '/aide']) {
  test(`${path} keeps its words on the screen, ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await answerWith(page, GUEST);
    await page.goto(path);
    await settled(page);
    const main = page.getByRole('main');
    await expect(main.getByRole('heading').first()).toBeAttached();
    await twice(page);
    const beyond = await main.evaluate((it) => {
      const words = document.createTreeWalker(it, NodeFilter.SHOW_TEXT);
      const out: string[] = [];
      while (words.nextNode()) {
        const range = document.createRange();
        range.selectNodeContents(words.currentNode);
        const { width: drawn, right } = range.getBoundingClientRect();
        if (drawn > 0 && right > innerWidth) out.push(words.currentNode.textContent!);
      }
      return { out, scrolls: it.scrollWidth - it.clientWidth };
    });
    expect(beyond).toEqual({ out: [], scrolls: 0 });
  });
}
