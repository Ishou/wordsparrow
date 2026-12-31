import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn } from './lib/api';
import { EXAMPLE } from './lib/authored';
import { openGrid, PHONE, settled, tapCell, wordStart } from './lib/play';

const sheetOf = (page: Page) => page.getByRole('dialog');
const opener = (page: Page) => page.getByRole('button', { name: 'Se connecter' });

async function openSheet(page: Page) {
  await answerWith(page, GUEST);
  await page.goto('/compte');
  await settled(page);
  await opener(page).click();
  await arrived(page);
}

// Two frames more: until the last one is drawn, the browser may still take a finger there for a scroll.
const arrived = (page: Page) => sheetOf(page).evaluate(async (sheet) => {
  await Promise.all(sheet.getAnimations().map((motion) => motion.finished));
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
});
const topOf = (page: Page) => sheetOf(page).evaluate((sheet) => Math.round(sheet.getBoundingClientRect().top));

/** What the page received of the gesture, in the report of a test that fails. */
async function noteTouches(page: Page) {
  await page.evaluate(() => {
    const touches: string[] = [];
    Object.assign(window, { touches });
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'lostpointercapture']) {
      document.addEventListener(type, (event) => {
        const { clientY, timeStamp, target } = event as PointerEvent;
        const sheet = document.querySelector<HTMLElement>('[role=dialog]:not([hidden])');
        touches.push([type, `y ${Math.round(clientY)}`, `at ${Math.round(timeStamp)}`, `on ${getComputedStyle(target as Element).touchAction} ${(target as Element).tagName}`, `sheet ${sheet?.dataset.state} ${Math.round(sheet?.getBoundingClientRect().top ?? 0)}`].join(', '));
      }, { capture: true });
    }
  });
}

test.afterEach(async ({ page }, info) => {
  if (info.status === info.expectedStatus) return;
  console.log((await page.evaluate(() => (window as { touches?: string[] }).touches ?? [])).join('\n'));
});

/** A finger the browser itself follows, so that it may still take the gesture for a scroll. */
async function finger(page: Page) {
  await noteTouches(page);
  const client = await page.context().newCDPSession(page);
  // The finger's own clock: a slow machine must not turn a flick into a slow pull.
  let clock = 0;
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: { x: number; y: number }) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [at] : [], timestamp: clock / 1000 });
  let from = { x: 0, y: 0 };
  return {
    down: async (x: number, y: number) => { clock = Date.now(); from = { x, y }; await send('touchStart', from); },
    pull: async (dy: number, { steps = 8, pause = 16 } = {}) => {
      for (let i = 1; i <= steps; i++) {
        clock += Math.max(pause, 8);
        await send('touchMove', { x: from.x, y: from.y + (dy * i) / steps });
        await page.waitForTimeout(pause);
      }
    },
    up: (after = 0) => { clock += after; return send('touchEnd'); },
  };
}

test.describe('on a phone', () => {
  test.use(PHONE);

  test('the sheet follows the finger, and comes back when let go early', async ({ page }) => {
    await openSheet(page);
    const rest = await topOf(page);
    const touch = await finger(page);
    await touch.down(195, rest + 14);
    await touch.pull(60);
    expect(await topOf(page)).toBe(rest + 60);
    await touch.up(150);
    await expect.poll(() => topOf(page)).toBe(rest);
    await expect(sheetOf(page)).toBeVisible();
  });

  test('pulled upwards it resists', async ({ page }) => {
    await openSheet(page);
    const rest = await topOf(page);
    const touch = await finger(page);
    await touch.down(195, rest + 14);
    await touch.pull(-300);
    expect(await topOf(page)).toBe(rest - 24);
    await touch.up();
    await expect.poll(() => topOf(page)).toBe(rest);
  });

  test('pulled far enough it goes away from where the finger left it', async ({ page }) => {
    await openSheet(page);
    const rest = await topOf(page);
    const touch = await finger(page);
    await touch.down(195, rest + 14);
    await touch.pull(260, { steps: 12 });
    await sheetOf(page).evaluate((sheet) => {
      const tops: number[] = [];
      Object.assign(window, { tops });
      const look = () => { if (sheet.isConnected) { tops.push(sheet.getBoundingClientRect().top); requestAnimationFrame(look); } };
      look();
    });
    await touch.up(150);
    await expect(sheetOf(page)).toBeHidden();
    const tops = await page.evaluate(() => (window as unknown as { tops: number[] }).tops);
    expect(Math.min(...tops)).toBeGreaterThanOrEqual(rest + 259);
    await expect(opener(page)).toBeFocused();
  });

  test('the report of a clue goes away the same way', async ({ page }) => {
    await openGrid(page);
    const cell = wordStart(page);
    await tapCell(cell);
    await page.getByRole('button', { name: 'Options de la grille' }).click();
    await page.getByRole('button', { name: /^Signaler/ }).click();
    // The menu it comes from is a dialog too, and is still leaving.
    await expect(page.getByTestId('report-clue-sheet')).toBeVisible();
    await arrived(page);
    const touch = await finger(page);
    await touch.down(195, (await topOf(page)) + 14);
    await touch.pull(420, { steps: 12 });
    await touch.up();
    await expect(sheetOf(page)).toBeHidden();
    await expect(cell).toBeFocused();
  });

  test('a flick closes it', async ({ page }) => {
    await openSheet(page);
    const touch = await finger(page);
    await touch.down(195, (await topOf(page)) + 14);
    await touch.pull(70, { steps: 3, pause: 0 });
    await touch.up();
    await expect(sheetOf(page)).toBeHidden();
  });

  test('a press beside it closes it', async ({ page }) => {
    await openSheet(page);
    await page.touchscreen.tap(195, 40);
    await expect(sheetOf(page)).toBeHidden();
  });

  test('words longer than the screen scroll without closing it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 300 });
    await openSheet(page);
    const rest = await topOf(page);
    const later = page.getByRole('button', { name: 'Plus tard' });
    await expect(later).not.toBeInViewport({ ratio: 1 });
    const touch = await finger(page);
    await touch.down(195, 250);
    await touch.pull(-200);
    await touch.up();
    await expect(later).toBeInViewport({ ratio: 1 });
    await touch.down(195, 120);
    await touch.pull(170);
    await touch.up();
    expect(await topOf(page)).toBe(rest);
    await expect(sheetOf(page)).toBeVisible();
  });
});

test.describe('on a computer', () => {
  test('it is a window in the middle, which the pointer does not drag', async ({ page }) => {
    await openSheet(page);
    const { width, height } = page.viewportSize()!;
    const box = (await sheetOf(page).boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - width / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(box.y + box.height / 2 - height / 2)).toBeLessThanOrEqual(1);
    await page.mouse.move(width / 2, box.y + 20);
    await page.mouse.down();
    await page.mouse.move(width / 2, box.y + 300, { steps: 5 });
    expect(await topOf(page)).toBe(Math.round(box.y));
    await page.mouse.up();
    await expect(sheetOf(page)).toBeVisible();
  });

  test('Escape closes it, and the button that opened it has the focus back', async ({ page }) => {
    await openSheet(page);
    await page.keyboard.press('Escape');
    await expect(sheetOf(page)).toBeHidden();
    await expect(opener(page)).toBeFocused();
  });
});

test('with reduced motion it is there at once, and gone at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openSheet(page);
  const durations = () => sheetOf(page).evaluate((sheet) => getComputedStyle(sheet).animationDuration);
  expect(await durations()).toMatch(/^(1ms|0\.001s)$/);
  await page.keyboard.press('Escape');
  await expect(sheetOf(page)).toBeHidden();
});

test('a question takes the focus, keeps it, and gives it back', async ({ page }) => {
  await answerWith(page, signedIn({ capabilities: ['grilles:all', 'grilles:generate'] }));
  await page.goto(`/mes-grilles/${EXAMPLE}`);
  await settled(page);
  const remove = page.getByRole('button', { name: 'Supprimer', exact: true });
  await remove.click();
  const question = page.getByRole('alertdialog');
  await expect(question).toBeFocused();
  await expect(page.locator('#root')).toHaveAttribute('aria-hidden', 'true');
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Tab');
    expect(await question.evaluate((sheet) => sheet.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(question).toBeHidden();
  await expect(remove).toBeFocused();
});

test.describe('Back, with the sheet to sign in open', () => {
  test.use(PHONE);

  test('closes it and stays on the page, then leaves', async ({ page }) => {
    await page.goto('/aide');
    await openSheet(page);
    await page.goBack();
    await expect(sheetOf(page)).toBeHidden();
    await expect(page).toHaveURL(/\/compte$/);
    await expect(opener(page)).toBeFocused();
    await opener(page).click();
    await arrived(page);
    await page.keyboard.press('Escape');
    await expect(sheetOf(page)).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/aide$/);
  });

  test('leaves at once, when the page was loaded again with it open', async ({ page }) => {
    await page.goto('/aide');
    await openSheet(page);
    await page.reload();
    await settled(page);
    await expect(opener(page)).toBeVisible();
    await expect(sheetOf(page)).toBeHidden();
    await page.goBack();
    await expect(page).toHaveURL(/\/aide$/);
  });

  for (const [name, path] of [['Recevoir un code par e-mail', '/connexion'], ['Confidentialité', '/confidentialite']] as const) {
    test(`finds the page again, once, from « ${name} »`, async ({ page }) => {
      await page.goto('/aide');
      await openSheet(page);
      await sheetOf(page).getByRole('link', { name }).click();
      await expect(page).toHaveURL(new RegExp(path));
      await expect(sheetOf(page)).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(/\/compte$/);
      await expect(opener(page)).toBeVisible();
      await expect(sheetOf(page)).toBeHidden();
      await page.goBack();
      await expect(page).toHaveURL(/\/aide$/);
    });
  }
});
