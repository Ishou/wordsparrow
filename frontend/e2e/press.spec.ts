import { expect, test, type Locator, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { settled } from './lib/play';

const widthOf = (target: Locator) => target.evaluate((node) => node.getBoundingClientRect().width);

async function open(page: Page, path: string) {
  await answerWith(page, GUEST);
  await page.goto(path);
  await settled(page);
}

test('a button goes in under the finger, and a press on its very edge still counts', async ({ page }) => {
  await open(page, '/compte');
  const button = page.getByRole('button', { name: 'Se connecter' });
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + 1, box.y + box.height / 2);
  expect(await widthOf(button)).toBeCloseTo(box.width, 1);
  await page.mouse.down();
  await expect.poll(() => widthOf(button)).toBeCloseTo(box.width * 0.97, 0);
  await page.mouse.up();
  await expect(page.getByRole('dialog')).toBeVisible();
});

test('a line inside a card keeps still', async ({ page }) => {
  await open(page, '/reglages');
  const line = page.getByRole('main').getByRole('link', { name: /^Aide/ });
  const box = (await line.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(200);
  expect(await widthOf(line)).toBeCloseTo(box.width, 1);
});

test('with reduced motion a button keeps its size', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/compte');
  const button = page.getByRole('button', { name: 'Se connecter' });
  const box = (await button.boundingBox())!;
  await page.mouse.move(box.x + 20, box.y + 20);
  await page.mouse.down();
  await page.waitForTimeout(200);
  expect(await widthOf(button)).toBeCloseTo(box.width, 1);
});
