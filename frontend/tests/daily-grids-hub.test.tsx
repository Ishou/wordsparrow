import { render, screen } from '@testing-library/react';
import { RouterProvider } from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DailySummary, PuzzleRepository } from '@/application';
import type { AppRouterContext } from '@/ui/routes/__root';
import { signedOutAuthClient } from '@/test/auth';
import { expectAxeClean } from '@/test/a11y';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { createAppRouter } from '@/ui/router';
import { DAILY_GRIDS_PATH, DAILY_PAGES_FROM, SITE_BASE_URL, dailyGridsHead, shiftIsoDate } from '@/ui/seo';
import { publishedDailies } from '../scripts/dailyPageData';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const FIRST = DAILY_PAGES_FROM;
const EVE = shiftIsoDate(FIRST, -1);
const THIRD = shiftIsoDate(FIRST, 2);
const summary = (date: string, gridNumber: number, difficulty: string | null = 'moyen'): DailySummary => ({ id: `p-${date}`, date, gridNumber, difficulty, totalLetterCells: 60 });
// The day before the first page is in the archive too, and the first of February opens a second month.
const LISTED = [summary('2027-02-01', 279), summary(THIRD, 252, null), summary(FIRST, 250), summary(EVE, 249)];
const NOINDEX = 'meta[name="robots"][content="noindex,follow"]';

async function visit(path: string, today: string, listDailySummaries: PuzzleRepository['listDailySummaries']) {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(`${today}T09:00:00Z`) });
  const puzzleRepository = { listDailySummaries, fetchDaily: async () => null, fetchById: async () => { throw new Error('unused'); } } as PuzzleRepository;
  window.history.replaceState({}, '', path);
  const router = createAppRouter({ context: { puzzleRepository, soloEntriesStore: createInMemorySoloEntriesStore() } as unknown as AppRouterContext, multiplayer: false, emailAuth: false });
  return render(<AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Renard 423'}><ToastProvider><RouterProvider router={router} /></ToastProvider></AuthProvider>);
}

async function open(today: string, list: PuzzleRepository['listDailySummaries']) {
  const view = await visit(DAILY_GRIDS_PATH, today, list);
  await screen.findByRole('heading', { level: 1, name: 'Mots fléchés par date' });
  await vi.waitFor(() => expect(document.title).toContain('Mots fléchés par date'));
  return view;
}

const days = () => screen.queryAllByRole('link').map((a) => a.getAttribute('href')).filter((href) => href?.startsWith(`${DAILY_GRIDS_PATH}/`));

describe('the list of the daily pages', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('leads to every day that has a page, newest first and by month', async () => {
    const list = vi.fn(async () => ({ items: LISTED, hasMore: false }));
    const { container } = await open('2027-02-01', list);
    const link = await screen.findByRole('link', { name: 'Mots fléchés du 3 janvier 2027 Grille n°250 · Niveau moyen' });
    expect(link).toHaveAttribute('href', `${DAILY_GRIDS_PATH}/${FIRST}`);
    expect(days()).toEqual(['2027-02-01', THIRD, FIRST].map((date) => `${DAILY_GRIDS_PATH}/${date}`));
    expect(screen.getAllByRole('heading', { level: 2 }).map((h) => h.textContent)).toEqual(['février 2027', 'janvier 2027']);
    expect(list).toHaveBeenCalledWith({ from: FIRST, to: '2027-02-01' });
    expect(document.querySelector(NOINDEX)).toBeNull();
    await expectAxeClean(container);
  });

  it('lists nothing and stays out of the index before the first day, without asking the server', async () => {
    const list = vi.fn();
    await open(EVE, list);
    expect(await screen.findByText('Aucune grille pour l’instant.')).toBeTruthy();
    expect(days()).toEqual([]);
    expect(list).not.toHaveBeenCalled();
    await vi.waitFor(() => expect(document.querySelector(NOINDEX)).not.toBeNull());
  });

  it('says that the server is away, and does not ask to leave the index for that', async () => {
    await open(THIRD, async () => { throw new Error('away'); });
    expect(await screen.findByText(/Les grilles ne s’affichent pas/)).toBeTruthy();
    expect(document.querySelector(NOINDEX)).toBeNull();
  });

  it.each([[EVE, 0], [FIRST, 1]])('is linked in the page of the calendar before the server answers, on %s: %i link', async (today, links) => {
    await visit('/grilles', today, () => new Promise(() => {}));
    await screen.findByLabelText('Chargement des grilles');
    expect(document.querySelectorAll('main a[href="/mots-fleches"]')).toHaveLength(links);
  });

  it('has an address of its own', () => {
    expect(dailyGridsHead(true).links).toContainEqual({ rel: 'canonical', href: `${SITE_BASE_URL}/mots-fleches` });
  });
});

describe('publishedDailies', () => {
  it('keeps the number and the difficulty that the list shows', async () => {
    const fetchFn = vi.fn(async () => new Response(JSON.stringify({ items: LISTED, hasMore: false })));
    const dailies = await publishedDailies({ apiUrl: 'https://api.test', today: THIRD, fetchFn });
    expect(dailies.map(({ date, gridNumber, difficulty }) => [date, gridNumber, difficulty])).toEqual([[THIRD, 252, null], [FIRST, 250, 'moyen']]);
  });
});
