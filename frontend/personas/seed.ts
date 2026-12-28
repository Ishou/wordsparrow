import type { Page } from '@playwright/test';
import type { components as Billing } from '../src/infrastructure/api/billing/types';
import type { components as Grid } from '../src/infrastructure/api/grid/types';
import type { components as Identity } from '../src/infrastructure/api/identity/types';
import type { Persona } from './personas';

const ARCHIVE_DAYS = 90;
const CELLS = 20;
const PLAYER = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const FRIEND = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c';

interface Answer {
  readonly path: string;
  readonly status: number;
  readonly body: unknown;
}

function archive(): Grid['schemas']['PuzzleSummary'][] {
  return Array.from({ length: ARCHIVE_DAYS }, (_, i) => ({
    id: `0190e3a4-7a2c-7c9e-8f10-${String(i).padStart(12, '0')}`,
    date: new Date(Date.now() - i * 86_400_000).toISOString().slice(0, 10),
    gridNumber: 300 - i,
    difficulty: null,
    totalLetterCells: CELLS,
  }));
}

function progressOf(percent: number): string {
  const filled = Array.from({ length: Math.round((percent / 100) * CELLS) }, (_, column) => column);
  return JSON.stringify({ e: filled.flatMap((column) => [0, column, 'A']), k: percent === 100 ? filled.flatMap((column) => [0, column]) : [], s: percent * 10 });
}

function answers({ access, pseudonym, games = [], custom = [] }: Persona, days: ReturnType<typeof archive>): Answer[] {
  const list: Grid['schemas']['ListDailyPuzzlesResponse'] = { items: days, hasMore: false };
  const whoami: Identity['schemas']['WhoAmIResponse'] = {
    userId: PLAYER,
    displayName: pseudonym ?? '',
    role: 'player',
    capabilities: ['billing:subscribe', 'hint', ...(access === 'subscriber' ? ['grilles:all', 'grilles:generate', 'multiplayer:host-unlimited'] : [])],
  };
  const month = (n: number) => new Date(Date.now() + n * 30 * 86_400_000).toISOString();
  const subscription: Billing['schemas']['SubscriptionView'] = { tier: 'complet', status: 'active', periodEnd: month(1) };
  const receipts = [0, -1, -2].map((n): Billing['schemas']['Receipt'] => ({ paidAt: month(n), amountMinorUnits: 200, currency: 'EUR', status: 'paid', receiptUrl: null }));
  const me: Identity['schemas']['User'] = { id: PLAYER, displayName: pseudonym ?? '', email: 'mesange@exemple.fr', role: 'player', capabilities: whoami.capabilities, createdAt: month(-3), providers: [{ provider: 'google', linkedAt: month(-3) }] };
  return [
    { path: '/users/me', status: 200, body: me },
    access === 'subscriber' ? { path: '/v1/subscription', status: 200, body: subscription } : { path: '/v1/subscription', status: 404, body: { type: 'about:blank', title: 'no-active-subscription', status: 404 } },
    { path: '/v1/receipts', status: 200, body: { receipts: access === 'subscriber' ? receipts : [], nextCursor: null } },
    { path: '/puzzles/daily/list', status: 200, body: list },
    { path: '/puzzles/custom', status: 200, body: { items: custom } },
    { path: '/users/me/lobbies', status: 200, body: games },
    { path: `/sessions/${PLAYER}/lobbies`, status: 200, body: games },
    access === 'guest' ? { path: '/auth/whoami', status: 401, body: { type: 'about:blank', title: 'unauthenticated', status: 401 } } : { path: '/auth/whoami', status: 200, body: whoami },
  ];
}

/** Makes the page's next load the one this player would see; anything not answered here goes to the preview mocks. */
export async function become(page: Page, persona: Persona, theme: string): Promise<void> {
  const days = archive();
  const stored: Record<string, string> = { 'wordsparrow.theme': theme };
  if (persona.past.length > 0) {
    stored['bliss.session.id'] = PLAYER;
    stored['wordsparrow.tour.seen'] = 'true';
  }
  persona.past.forEach((percent, i) => {
    if (percent > 0) stored[`bliss.solo.grid.${PLAYER}.${days[i + 1].id}`] = progressOf(percent);
  });
  await page.addInitScript(
    ({ stored, answers }) => {
      for (const [key, value] of Object.entries(stored)) localStorage.setItem(key, value);
      const send = window.fetch;
      window.fetch = (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const answer = answers.find(({ path }) => url.pathname.endsWith(path));
        if (!answer) return send(input, init);
        return Promise.resolve(new Response(JSON.stringify(answer.body), { status: answer.status, headers: { 'content-type': 'application/json' } }));
      };
    },
    { stored, answers: answers(persona, days) },
  );
}

/** Follows the link a friend sent: the preview mocks forget their games on a load, so the friend creates one once the site is open. */
export async function followInvitation(page: Page): Promise<void> {
  await page.evaluate(async (ownerSessionId) => {
    const created = await fetch('/v1/lobbies', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ownerSessionId, ownerPseudonym: 'Léa' }) });
    const { code } = await created.json();
    history.pushState(null, '', `/join/${code}`);
    dispatchEvent(new PopStateEvent('popstate'));
  }, FRIEND);
  await page.waitForURL('**/lobby/*');
}
