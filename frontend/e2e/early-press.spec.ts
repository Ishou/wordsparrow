import { expect, test, type Page } from '@playwright/test';

import { answerWith, GUEST, signedIn, type Answer } from './lib/api';

test.skip(!process.env.E2E_BUILT_SITE, 'only the built site shows a page before the app has started');

/** Opens the prerendered page without its app, which starts when the returned function is called. */
async function openBeforeApp(page: Page, path: string, answers: ReadonlyArray<Answer>): Promise<() => void> {
  await answerWith(page, answers);
  let start = () => {};
  const started = new Promise<void>((resolve) => { start = resolve; });
  await page.route(/\/assets\/index-[^/]*\.js$/, async (route) => {
    await started;
    await route.continue();
  });
  await page.goto(path, { waitUntil: 'commit' });
  return start;
}

const appStarted = (page: Page) =>
  page.waitForFunction(() => Object.keys(document.getElementById('root')!).some((key) => key.startsWith('__reactContainer')));

for (const [path, name] of [['/grilles/multijoueur', 'Nouvelle partie'], ['/', /Garde tes grilles/]] as const) {
  test(`« ${String(name)} » pressed before the app on ${path} opens what it offers a guest`, async ({ page }) => {
    const start = await openBeforeApp(page, path, GUEST);
    const control = page.getByRole('button', { name });
    await control.click();
    await expect(control).toHaveAttribute('aria-busy', 'true');
    start();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
}

for (const [width, name] of [[390, 'Joue à plusieurs'], [1280, 'Crée une partie']] as const) {
  test(`the card to play together already says « ${name} » before the app, ${width} px wide`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await openBeforeApp(page, '/', GUEST);
    const card = page.locator('main a[href="/a-plusieurs"]');
    await expect(card).toHaveAccessibleName(name);
    await card.click();
    await page.waitForURL('/a-plusieurs', { waitUntil: 'commit' });
  });
}

test('« Nouvelle partie » pressed twice before the app creates one game', async ({ page }) => {
  let created = 0;
  page.on('request', (request) => { if (request.method() === 'POST' && new URL(request.url()).pathname === '/v1/lobbies') created += 1; });
  const start = await openBeforeApp(page, '/grilles/multijoueur', signedIn());
  await page.getByRole('button', { name: 'Nouvelle partie' }).dblclick();
  start();
  await page.waitForURL(/\/lobby\//);
  expect(created).toBe(1);
});

test('« Joue à l’infini » pressed before the app takes a subscriber to the options, past the offer', async ({ page }) => {
  await page.addInitScript(() => {
    const look = () => { if (document.querySelector('main a[href="/abonnement"]')) sessionStorage.setItem('offered', 'yes'); requestAnimationFrame(look); };
    look();
  });
  const start = await openBeforeApp(page, '/', signedIn({ capabilities: ['hint', 'grilles:generate'] }));
  await page.getByRole('link', { name: /Joue à l’infini/ }).click();
  await page.waitForURL('/sur-mesure', { waitUntil: 'commit' });
  start();
  await expect(page.getByRole('button', { name: 'Commencer' })).toBeVisible();
  expect(await page.evaluate(() => sessionStorage.getItem('offered'))).toBeNull();
});

test('the offer to create an account, pressed before the app, opens nothing for a signed-in player', async ({ page }) => {
  const start = await openBeforeApp(page, '/', signedIn());
  await page.getByRole('button', { name: /Garde tes grilles/ }).click();
  start();
  await expect(page.getByRole('link', { name: /Mésange 12/ })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('a link pressed before the app opens its page', async ({ page }) => {
  await openBeforeApp(page, '/grilles/multijoueur', GUEST);
  await page.getByRole('link', { name: 'Rejoindre' }).click();
  await page.waitForURL('/join', { waitUntil: 'commit' });
});

for (const path of ['/', '/grilles', '/grilles/multijoueur', '/reglages', '/abonnement']) {
  test(`the skip link used before the app on ${path} still leads to the content once it has started`, async ({ page, isMobile }) => {
    test.skip(isMobile, 'a phone has no Tab key');
    const start = await openBeforeApp(page, path, GUEST);
    await expect(page.getByRole('main')).toBeAttached();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Aller au contenu' })).toBeFocused();
    await page.keyboard.press('Enter');
    start();
    await appStarted(page);
    await expect(page.getByRole('main')).toBeFocused();
    await expect(page.getByRole('heading', { level: 1 })).toBeAttached();
    await expect(page.getByRole('main')).toBeFocused();
  });
}
