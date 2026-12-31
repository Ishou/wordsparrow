import { screen, render } from '@testing-library/react';
import { createMemoryHistory, createRootRoute, createRoute, createRouter, Outlet, RouterProvider } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import { expectAxeClean } from '@/test/a11y';
import { AuthProvider } from '@/ui/components/auth';
import { signedOutAuthClient } from '@/test/auth';
import { DAILY_PAGES_FROM, SITE_BASE_URL, dailyPageHead, fullDateFr, isPublishedDay, shiftIsoDate } from '@/ui/seo';
import { DailyGridScreen } from '@/ui/v2/DailyGridScreen';
import { publishedDays } from '../scripts/dailyPageData';

const FIRST = DAILY_PAGES_FROM;
const SECOND = shiftIsoDate(FIRST, 1);
const THIRD = shiftIsoDate(FIRST, 2);

const puzzle: Puzzle = {
  id: 'p1', title: 'T', language: 'fr', width: 3, height: 2, hintsAllowed: 3, hintsRemaining: 3,
  cells: [
    {
      kind: 'definition',
      position: { row: 0, col: 0 },
      clues: [{ text: 'Précieux métal', arrow: 'right' }, { text: 'Avant midi', arrow: 'down-right' }],
    },
    ...[[0, 1], [0, 2], [1, 0], [1, 1], [1, 2]].map(([row, col]) => ({ kind: 'letter' as const, position: { row: row!, col: col! }, entry: '' })),
  ],
};

async function renderDay(date: string, today: string, shown: Puzzle = puzzle) {
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = createRoute({
    getParentRoute: () => root,
    path: '/',
    component: () => <DailyGridScreen date={date} today={today} puzzle={shown} />,
  });
  const router = createRouter({ routeTree: root.addChildren([route]), history: createMemoryHistory() });
  const view = render(
    <AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Renard 423'}>
      <RouterProvider router={router as never} />
    </AuthProvider>,
  );
  await screen.findByRole('heading', { level: 1 });
  return view;
}

describe('daily grid page', () => {
  it('lists every clue with its answer length and links to the grid', async () => {
    const { container } = await renderDay(SECOND, THIRD);
    expect(screen.getByRole('heading', { level: 1, name: `Mots fléchés du ${fullDateFr(SECOND)}` })).toBeTruthy();
    expect(screen.getByText('Précieux métal (2 lettres)')).toBeTruthy();
    expect(screen.getByText('Avant midi (3 lettres)')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Jouer cette grille' })).toHaveAttribute('href', `/play?date=${SECOND}`);
    expect(screen.getByRole('link', { name: 'Grille précédente' })).toHaveAttribute('href', `/mots-fleches/${FIRST}`);
    expect(screen.getByRole('link', { name: 'Grille suivante' })).toHaveAttribute('href', `/mots-fleches/${THIRD}`);
    expect(screen.getByRole('link', { name: 'Mots fléchés par date' })).toHaveAttribute('href', '/mots-fleches');
    await expectAxeClean(container);
  });

  it('shows the grid number and difficulty when they are known', async () => {
    const known = await renderDay(SECOND, THIRD, { ...puzzle, gridNumber: 12, difficulty: 'moyen' });
    expect(screen.getByText('Grille n°12 · Niveau moyen')).toBeTruthy();
    known.unmount();
    await renderDay(SECOND, THIRD);
    expect(screen.queryByText(/Niveau|n°/)).toBeNull();
  });

  it('never links outside the published days', async () => {
    await renderDay(FIRST, FIRST);
    expect(screen.queryByRole('link', { name: 'Grille précédente' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Grille suivante' })).toBeNull();
  });

  it('publishes from the start date up to today only', () => {
    expect(isPublishedDay(FIRST, SECOND)).toBe(true);
    expect(isPublishedDay(shiftIsoDate(FIRST, -1), SECOND)).toBe(false);
    expect(isPublishedDay(THIRD, SECOND)).toBe(false);
  });

  it('gives each day its own title and canonical, and keeps unpublished days out of the index', () => {
    const head = dailyPageHead(FIRST, true);
    expect(head.meta).toContainEqual({ title: 'Mots fléchés du 3 janvier 2027 — WordSparrow' });
    expect(head.links).toContainEqual({ rel: 'canonical', href: `${SITE_BASE_URL}/mots-fleches/${FIRST}` });
    expect(head.meta.some((m) => m.name === 'robots')).toBe(false);
    expect(dailyPageHead(FIRST, false).meta).toContainEqual({ name: 'robots', content: 'noindex,follow' });
  });
});

describe('publishedDays', () => {
  const page = (dates: string[], hasMore: boolean) =>
    new Response(JSON.stringify({ items: dates.map((date) => ({ date })), hasMore }));

  it('follows the list back to the start date, newest first', async () => {
    const fetchFn = vi.fn()
      .mockResolvedValueOnce(page([THIRD], true))
      .mockResolvedValueOnce(page([SECOND, FIRST], false));
    const days = await publishedDays({ apiUrl: 'https://api.test', today: THIRD, fetchFn });
    expect(days).toEqual([THIRD, SECOND, FIRST]);
    expect((fetchFn.mock.calls[1]![0] as Request).url).toBe(`https://api.test/v1/puzzles/daily/list?from=${FIRST}&to=${SECOND}`);
  });

  it('builds nothing without an API or before the start date', async () => {
    const fetchFn = vi.fn();
    expect(await publishedDays({ apiUrl: undefined, today: THIRD, fetchFn })).toEqual([]);
    expect(await publishedDays({ apiUrl: 'https://api.test', today: shiftIsoDate(FIRST, -1), fetchFn })).toEqual([]);
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it('fails the build when the API stays down', async () => {
    const fetchFn = vi.fn().mockImplementation(async () => new Response('', { status: 503 }));
    await expect(publishedDays({ apiUrl: 'https://api.test', today: FIRST, fetchFn, retryDelayMs: 0 })).rejects.toThrow(/api\.test.*HTTP 503/);
    expect(fetchFn).toHaveBeenCalledTimes(3);
  });

  it('fails the build when the API lists no day, rather than taking every page out of the index', async () => {
    const fetchFn = vi.fn().mockImplementation(async () => page([], false));
    await expect(publishedDays({ apiUrl: 'https://api.test', today: FIRST, fetchFn, retryDelayMs: 0 })).rejects.toThrow(/no day/);
  });
});
