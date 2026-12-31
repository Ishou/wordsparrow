import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { answerWith, signedIn } from './lib/api';
import { PHONE, settled } from './lib/play';

/** What may be written on the sky itself; anything else needs a ground of its own. */
const INKS = ['--colors-ws-sky-text', '--colors-ws-text', '--colors-ws-text-muted'];
const BRANCH = 'svg[viewBox="0 0 300 330"]';

/** Notes every place the branch takes, from the first image on, while every answer is late. */
async function watched(page: Page): Promise<() => Promise<ReadonlyArray<string>>> {
  await page.addInitScript((branch) => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const look = () => {
      requestAnimationFrame(look);
      if (!document.querySelector('main#main-content')) return;
      const all = [...document.querySelectorAll(branch)].filter((svg) => svg.checkVisibility());
      const now = all.map((svg) => {
        const { left, bottom, width } = svg.getBoundingClientRect();
        return `${Math.round(width)} wide, ${Math.round(left)} from the left, ${Math.round(innerHeight - bottom)} from the bottom`;
      }).join(' and ') || 'none';
      if (!seen.includes(now)) seen.push(now);
    };
    document.addEventListener('readystatechange', () => requestAnimationFrame(look), { once: true });
    const send = window.fetch;
    window.fetch = async (...request) => {
      if (String(request[0] instanceof Request ? request[0].url : request[0]).includes('/v1/')) await new Promise((next) => setTimeout(next, 700));
      return send(...request);
    };
  }, BRANCH);
  return () => page.evaluate(() => (window as unknown as { seen: string[] }).seen);
}

for (const [device, use, place] of [
  ['a phone', PHONE, '215 wide, 0 from the left, 0 from the bottom'],
  ['a small computer', { viewport: { width: 1280, height: 800 } }, '215 wide, 0 from the left, 0 from the bottom'],
  ['a large computer', { viewport: { width: 1600, height: 900 } }, '260 wide, 0 from the left, 0 from the bottom'],
] as const) {
  test.describe(`on ${device}`, () => {
    test.use(use);
    for (const [persona, path] of [['visitor', '/creer'], ['beginner', '/creer'], ['subscriber', '/creer'], ['subscriber', '/mes-grilles'], ['subscriber', '/grilles/en-cours'], ['beginner', '/abonnement'], ['visitor', '/join'], ['visitor', '/a-propos']] as const) {
      test(`${path}, ${persona}: one branch, the same from the first image to the last`, async ({ page }) => {
        await become(page, PERSONAS[persona], 'apresMidi');
        const seen = await watched(page);
        await page.goto(path);
        await page.waitForTimeout(2200);
        await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
        expect(await seen()).toEqual([place]);
      });
    }

    test('going from one page to another leaves it where it is', async ({ page }) => {
      await become(page, PERSONAS.visitor, 'apresMidi');
      const seen = await watched(page);
      await page.goto('/confidentialite');
      await settled(page);
      await page.getByRole('link', { name: 'À propos' }).evaluate((link: HTMLElement) => link.click());
      await expect(page).toHaveURL(/a-propos/);
      await settled(page);
      expect((await seen()).at(-1)).toBe(place);
    });
  });
}

test.describe('words over the branch', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const ambience of ['matin', 'apresMidi', 'soir', 'nuit']) {
    for (const where of ['top', 'end'] as const) {
      test(`read well, ${ambience}, at the ${where} of a long page`, async ({ page }) => {
        await become(page, PERSONAS.visitor, ambience);
        await page.goto('/confidentialite');
        await settled(page);
        if (where === 'end') await page.getByRole('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
        const inks = await page.getByRole('main').evaluate((main, all) => all.map((name) => {
          main.style.color = `var(${name})`;
          const { color } = getComputedStyle(main);
          return color.match(/[\d.]+/g)!.map(Number);
        }), INKS);
        // Only the sky is left: every point of it may have a word on it.
        await page.getByRole('main').evaluate((main) => { main.style.visibility = 'hidden'; for (const el of main.querySelectorAll<HTMLElement>('*')) el.style.visibility = 'hidden'; });
        const { width, height } = page.viewportSize()!;
        const image = (await page.screenshot({ clip: { x: 0, y: height - 330, width: Math.min(width, 260), height: 330 } })).toString('base64');
        const worst = await page.evaluate(async ({ image, inks }) => {
          const drawn = await createImageBitmap(await (await fetch(`data:image/png;base64,${image}`)).blob());
          const canvas = new OffscreenCanvas(drawn.width, drawn.height).getContext('2d')!;
          canvas.drawImage(drawn, 0, 0);
          const { data } = canvas.getImageData(0, 0, drawn.width, drawn.height);
          const light = (rgb: ArrayLike<number>) => [0.2126, 0.7152, 0.0722].reduce((sum, part, i) => { const v = rgb[i]! / 255; return sum + part * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4); }, 0);
          const grounds: number[] = [];
          for (let i = 0; i < data.length; i += 4) grounds.push(light(data.subarray(i, i + 3)));
          return inks.map((ink) => grounds.reduce((least, ground) => Math.min(least, (Math.max(light(ink), ground) + 0.05) / (Math.min(light(ink), ground) + 0.05)), 21));
        }, { image, inks });
        for (const ratio of worst) expect(ratio).toBeGreaterThanOrEqual(4.5);
      });
    }
  }
});

test.describe('nothing else is written on the sky', () => {
  test.use(PHONE);
  const strangers = (page: Page) => page.getByRole('main').evaluate((main, names) => {
    const probe = main.appendChild(document.createElement('i'));
    const allowed = names.map((name) => { probe.style.color = `var(${name})`; return getComputedStyle(probe).color; });
    probe.style.color = 'var(--colors-ws-ground-text)';
    const cream = getComputedStyle(probe).color;
    probe.remove();
    const grounded = (el: Element | null): boolean => el !== null && el !== main && (getComputedStyle(el).backgroundImage !== 'none' || Number(/, ([\d.]+)\)$/.exec(getComputedStyle(el).backgroundColor.replace(/^rgb\((.*)\)$/, 'rgba($1, 1)'))?.[1] ?? 1) > 0.6 || grounded(el.parentElement));
    // A drawing and a day of the calendar bring their own ground, under the words.
    // The dark ground of the page has words of its own, which must lie on it whole.
    const onGround = (el: Element): boolean => getComputedStyle(el).color === cream && [...main.querySelectorAll('[data-ground]')].some((ground) => {
      const [under, { top, bottom }] = [ground.getBoundingClientRect(), el.getBoundingClientRect()];
      return top >= under.top && bottom <= under.bottom;
    });
    const words = document.createTreeWalker(main, NodeFilter.SHOW_TEXT);
    const found: string[] = [];
    while (words.nextNode()) {
      const el = words.currentNode.parentElement!;
      const { color } = getComputedStyle(el);
      if (words.currentNode.nodeValue!.trim() && el.checkVisibility({ visibilityProperty: true }) && !el.closest('svg, td') && el.getBoundingClientRect().width > 1 && !grounded(el) && !onGround(el) && !allowed.includes(color)) found.push(`${words.currentNode.nodeValue}: ${color}`);
    }
    return found;
  }, INKS);

  for (const ambience of ['apresMidi', 'nuit']) {
    for (const persona of ['visitor', 'subscriber'] as const) {
      test(`${persona}, ${ambience}`, async ({ page }) => {
        await become(page, PERSONAS[persona], ambience);
        for (const path of ['/creer', '/sur-mesure', '/a-plusieurs', '/abonnement', '/reglages', '/compte', '/grilles', '/grilles/en-cours', '/mes-grilles', '/join', '/aide', '/a-propos', ...(persona === 'visitor' ? ['/connexion'] : [])]) {
          await page.goto(path);
          await settled(page);
          await expect(page.locator('main [aria-busy="true"]')).toHaveCount(0);
          expect(await strangers(page), path).toEqual([]);
        }
      });
    }

    for (const [path, button] of [['/creer', undefined], ['/sur-mesure', 'Commencer'], ['/a-plusieurs', 'Créer une partie']] as const) {
      test(`an error brings its own ground: ${path}, ${ambience}`, async ({ page }) => {
        await page.addInitScript((theme) => { localStorage.setItem('wordsparrow.theme', theme); localStorage.setItem('wordsparrow.signedInAs', 'Mésange'); }, ambience);
        const failing = [{ method: 'post', path: '/v1/puzzles/custom', status: 500 }, { method: 'post', path: '/v1/lobbies', status: 500 }] as const;
        await answerWith(page, button ? [...signedIn({ capabilities: ['hint', 'grilles:generate'] }), ...failing] : [{ path: '/v1/auth/whoami', status: 500 }]);
        await page.goto(path);
        await settled(page);
        if (button) await page.getByRole('button', { name: button }).click();
        await expect(page.getByRole('alert')).toBeVisible();
        expect(await strangers(page)).toEqual([]);
      });
    }
  }
});
