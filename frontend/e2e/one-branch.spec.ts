import { expect, test, type Page } from '@playwright/test';

import { PERSONAS } from '../personas/personas';
import { become } from '../personas/seed';
import { answerWith, signedIn } from './lib/api';
import { hardToRead, twiceTheText } from './lib/inkContrast';
import { PHONE, settled } from './lib/play';

/** What may be written on the sky or the ground of a page; anything else needs a ground of its own. */
const INKS = ['--colors-ws-sky-text', '--colors-ws-text', '--colors-ws-text-muted', '--colors-ws-ground-text'];
const BRANCH = 'svg[data-branch]';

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
        const { right, top, width } = svg.getBoundingClientRect();
        return `${Math.round(width)} wide, ${Math.round(innerWidth - right)} from the right, ${Math.round(top)} from the top`;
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

const place = '285 wide, 0 from the right, -104 from the top';
for (const [device, use] of [
  ['a phone', PHONE],
  ['a small computer', { viewport: { width: 1280, height: 800 } }],
  ['a large computer', { viewport: { width: 1600, height: 900 } }],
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

test.describe('words of a page', () => {
  test.use({ viewport: { width: 390, height: 844 } });
  for (const ambience of ['matin', 'apresMidi', 'soir', 'nuit']) {
    for (const twice of [false, true]) {
      test(`read well wherever they lie, ${ambience}${twice ? ', twice as large' : ''}`, async ({ page }) => {
        await become(page, PERSONAS.visitor, ambience);
        for (const path of ['/confidentialite', '/connexion', '/reglages', '/nulle-part']) {
          await page.goto(path);
          await settled(page);
          if (twice) await twiceTheText(page);
          expect(await hardToRead(page), `${path}, top`).toEqual([]);
          await page.getByRole('main').evaluate((main) => main.scrollTo(0, main.scrollHeight));
          await settled(page);
          expect(await hardToRead(page), `${path}, end`).toEqual([]);
        }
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
