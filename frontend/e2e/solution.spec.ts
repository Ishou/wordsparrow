import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { atNight, choose, looks } from './lib/display';
import { ANSWERS, PHONE, settled } from './lib/play';

test.use(PHONE);

test('a guest looks at the solution of a past grid, moves around it, and finds their letters again', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.goto('/play?date=2026-05-04');
  await settled(page);
  const { row, col, letter } = ANSWERS[0]!;
  const cell = page.locator(`input[data-row="${row}"][data-col="${col}"]`);
  const wrong = letter === 'T' ? 'N' : 'T';
  await cell.first().locator('..').click();
  await page.keyboard.press(wrong);

  await page.getByRole('button', { name: 'Révéler', exact: true }).click();
  await page.getByRole('button', { name: 'Toute la grille' }).click();
  await page.getByRole('dialog', { name: 'Voir la solution ?' }).getByRole('button', { name: 'Voir la solution' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  const given = page.getByRole('textbox', { name: `Ligne ${row + 1}, colonne ${col + 1}, lettre révélée`, exact: true });
  await expect(given).toHaveValue(letter);
  // The cursor is in the solution, whose definitions can be read one after the other.
  const inHand = page.locator('input:focus');
  await expect(inHand).toHaveAttribute('aria-label', /lettre révélée$/);
  const before = await inHand.getAttribute('aria-label');
  await page.getByRole('button', { name: 'Définition suivante' }).click();
  await expect.poll(() => inHand.getAttribute('aria-label')).not.toBe(before);
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);

  await page.getByRole('button', { name: 'Revenir à ma grille' }).click();
  await expect(page.getByRole('textbox', { name: `Ligne ${row + 1}, colonne ${col + 1}`, exact: true })).toHaveValue(wrong);
  await expect(given).toHaveCount(0);
});

for (const [width, date, name, drawn] of [
  [320, '2026-06-24', 'Mercredi 24 juin', '24 juin'],
  [360, '2026-07-01', 'Mercredi 1er juillet', '1er juil.'],
  [360, '2026-02-24', 'Mardi 24 février', '24 févr.'],
  [430, '2026-06-24', 'Mercredi 24 juin', 'Mer. 24 juin'],
  [600, '2026-06-24', 'Mercredi 24 juin', 'Mercredi 24 juin'],
] as const) {
  for (const large of [false, true]) {
    test(`${name} is whole beside the bulb, ${width} px wide${large ? ', in large text' : ''}`, async ({ page }) => {
      if (large) await choose(page, 'largeText');
      await page.setViewportSize({ width, height: 700 });
      await answerWith(page, GUEST);
      await page.goto(`/play?date=${date}`);
      await page.getByRole('button', { name: 'Révéler', exact: true }).waitFor();
      const day = page.getByRole('heading', { level: 1, name, exact: true });
      await expect(day.getByText(drawn, { exact: true })).toBeVisible();
      expect(await day.evaluate((h1) => h1.scrollWidth <= h1.clientWidth)).toBe(true);
    });
  }
}

for (const [width, height] of [[320, 568], [390, 844], [844, 390], [640, 400], [1280, 800]] as const) {
  test(`the way to today’s grid holds beside the solution, ${width} by ${height}`, async ({ page }) => {
    await choose(page, 'largeText');
    await page.setViewportSize({ width, height });
    await answerWith(page, GUEST);
    await page.goto('/play?date=2026-05-04');
    await settled(page);
    await page.getByRole('button', { name: 'Révéler', exact: true }).click();
    await page.getByRole('button', { name: 'Toute la grille' }).click();
    await page.getByRole('button', { name: 'Voir la solution' }).click();
    const [today, back] = [page.getByRole('link', { name: 'Jouer la grille du jour' }), page.getByRole('button', { name: 'Revenir à ma grille' })];
    for (const way of [today, back]) await expect(way).toBeInViewport({ ratio: 1 });
    await today.click();
    await expect(page).toHaveURL(/\/play$/);
  });
}

test('a guest takes two letters of a past grid, one press for the second, and finds them marked after a reload', async ({ page }) => {
  await answerWith(page, GUEST);
  await page.goto('/play?date=2026-05-04');
  await settled(page);
  const revealed = page.getByRole('textbox', { name: /lettre révélée$/ });
  await page.getByRole('button', { name: 'Révéler', exact: true }).click();
  await settled(page);
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map(({ id, nodes }) => `${id}: ${nodes[0]?.html}`)).toEqual([]);
  await page.getByRole('button', { name: 'Une lettre' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(revealed).toHaveCount(1);
  await expect(revealed.first()).toBeFocused();
  await page.getByRole('button', { name: 'Révéler une lettre' }).click();
  await expect(revealed).toHaveCount(2);
  await settled(page);

  await page.reload();
  await settled(page);
  await expect(revealed).toHaveCount(2);
  for (const input of await revealed.all()) {
    const at = { row: Number(await input.getAttribute('data-row')), col: Number(await input.getAttribute('data-col')) };
    await expect(input).toHaveValue(ANSWERS.find((a) => a.row === at.row && a.col === at.col)!.letter);
  }
});

for (const night of [false, true]) {
  test(`a revealed letter keeps a line of its own in a strong contrast (${night ? 'night' : 'day'})`, async ({ page }) => {
    await page.emulateMedia({ contrast: 'more' });
    if (night) await atNight(page);
    await answerWith(page, GUEST);
    await page.goto('/play?date=2026-05-04');
    await settled(page);
    await page.getByRole('button', { name: 'Révéler', exact: true }).click();
    await page.getByRole('button', { name: 'Ce mot' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await settled(page);
    const given = page.locator('[data-cell-state="given"]');
    await expect(given.first()).toBeVisible();
    // The word in hand is ringed; the next one leaves the revealed letters to themselves.
    await page.getByRole('button', { name: 'Définition suivante' }).click();
    const { line, lineOnGround, textOnGround } = await looks(page, '[data-cell-state="given"]:not([data-selected]):not([data-in-hand])');
    expect(line).toBeGreaterThanOrEqual(1.5);
    expect(lineOnGround).toBeGreaterThan(4.5);
    expect(textOnGround).toBeGreaterThan(7);
  });
}
