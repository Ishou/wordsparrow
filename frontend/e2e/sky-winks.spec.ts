// A touch on the sun or the moon is answered once, and never takes a press from the page (ADR-0129 « Motion »).
import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST } from './lib/api';
import { boxOf, inHand, PHONE, settled } from './lib/play';

test.use(PHONE);

/** Opens a page and notes what answers; each gesture is held at its start, so that a slow machine does not miss it. */
async function open(page: Page, path: string, theme: string): Promise<void> {
  await answerWith(page, GUEST);
  await page.addInitScript((chosen) => {
    localStorage.setItem('wordsparrow.theme', chosen);
    const answered: string[] = [];
    Object.assign(window, { answered });
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...how) {
      const animation = animate.apply(this, how);
      const { wink } = (this as SVGElement).dataset;
      if (wink) animation.pause();
      if (wink && this.getBoundingClientRect().width > 0) answered.push(wink === 'body' ? /^\w+/.exec((animation.effect as KeyframeEffect).getKeyframes().at(-1)!.transform as string)![0] : wink);
      return animation;
    };
  }, theme);
  await page.goto(path);
  await settled(page);
}

/** Touches the drawing, `aside` of its middle in shares of its width, and says what has answered since the page opened. */
async function touchBody(page: Page, aside = 0): Promise<string[]> {
  const { x, y, width } = await boxOf(page.locator('[data-sky-body]:visible'));
  return touchAt(page, x + width * (0.5 + aside), y + width / 2);
}
async function touchAt(page: Page, x: number, y: number): Promise<string[]> {
  await page.touchscreen.tap(x, y);
  return answered(page);
}
function answered(page: Page): Promise<string[]> {
  return page.evaluate(async () => {
    await new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next)));
    return (window as unknown as { answered: string[] }).answered;
  });
}

for (const [theme, moves] of [['matin', ['scale']], ['apresMidi', ['rotate']], ['soir', ['translateY']], ['nuit', ['rotate', 'dozes']]] as const) {
  for (const path of ['/', '/reglages']) test(`${path}: a touch is answered once, ${theme}`, async ({ page }) => {
    await open(page, path, theme);
    expect(await touchBody(page, -0.42)).toEqual([]);
    expect(await touchBody(page)).toEqual(moves);
    expect(await touchBody(page, 0.2)).toEqual(moves);
    await page.evaluate(() => document.getAnimations().filter(({ effect }) => (effect as KeyframeEffect).target?.matches('[data-wink]')).forEach((animation) => animation.finish()));
    await expect(page.locator('[data-wink=dozes]')).toHaveCount(0);
    expect(await touchBody(page)).toEqual([...moves, ...moves]);
  });
}

test('a button over the sun receives its press, and the sun keeps still', async ({ page }) => {
  await open(page, '/reglages', 'apresMidi');
  const back = await boxOf(page.getByRole('link', { name: 'Retour' }));
  const [x, y] = [back.x + back.width / 2, back.y + back.height / 2];
  const sun = page.locator('[data-sky-body]:visible');
  const { x: left, y: top, width } = await boxOf(sun);
  await sun.evaluate((body, [dx, dy]) => { (body as SVGElement).style.translate = `${dx}px ${dy}px`; }, [x - left - width / 2, y - top - width / 2]);
  expect(await touchAt(page, x, y)).toEqual([]);
  await expect(page).toHaveURL(/\/$/);
});

test('once the page has scrolled past the sun, nothing answers in its place', async ({ page }) => {
  await open(page, '/', 'apresMidi');
  await page.setViewportSize({ width: 390, height: 420 });
  await page.locator('main').evaluate((main) => main.scrollTo(0, 400));
  await expect.poll(() => page.locator('[data-sky-body]:visible').evaluate((body) => body.getBoundingClientRect().bottom)).toBeLessThan(0);
  expect(await touchBody(page)).toEqual([]);
});

test('a press beside an open sheet only closes it', async ({ page }) => {
  await open(page, '/compte', 'apresMidi');
  await page.getByRole('main').getByRole('button', { name: 'Se connecter' }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet).toBeVisible();
  await settled(page);
  expect(await touchBody(page)).toEqual([]);
  await expect(sheet).toBeHidden();
  expect(await answered(page)).toEqual([]);
});

test.describe('with a mouse', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('a move that ends over the sun is not a touch', async ({ page }) => {
    await open(page, '/play', 'apresMidi');
    // The sun of the page that waits for the grid gives way to another one.
    await expect(inHand(page)).toBeVisible();
    await settled(page);
    const { x, y, width } = await boxOf(page.locator('[data-sky-body]:visible'));
    const middle = [x + width / 2, y + width / 2] as const;
    await page.mouse.move(middle[0] - 200, middle[1]);
    await page.mouse.down();
    await page.mouse.move(...middle, { steps: 5 });
    await page.mouse.up();
    expect(await answered(page)).toEqual([]);
    await page.mouse.click(...middle);
    expect(await answered(page)).toEqual(['rotate']);
  });
});

for (const by of ['device', 'player']) test(`nothing moves when less motion is asked for by the ${by}`, async ({ page }) => {
  if (by === 'device') await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/', 'nuit');
  if (by === 'player') await page.evaluate(() => { document.documentElement.dataset.motion = 'reduced'; });
  expect(await touchBody(page)).toEqual([]);
});
