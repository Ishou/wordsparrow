import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { DailySummary } from '@/application';
import { Route as PlayRoute } from '@/ui/routes/play';
import { DailyCalendar, type DailyCalendarProps } from '@/ui/v2/DailyCalendar';
import { deriveDayInfos } from '@/ui/v2/dailyCalendarModel';
import { expectAxeClean } from '@/test/a11y';

function summary(date: string, id = date): DailySummary {
  return { id, date, gridNumber: 42, difficulty: null, totalLetterCells: 10 };
}

const TODAY = '2026-06-30';
const INFOS = deriveDayInfos(
  [summary('2026-06-29', 'done-d'), summary('2026-06-28', 'prog-d'), summary(TODAY, 'today-d'), summary('2026-06-01', 'old-d')],
  (id) =>
    id === 'done-d'
      ? { locked: 10, filled: 10 }
      : id === 'prog-d'
        ? { locked: 0, filled: 3 }
        : { locked: 0, filled: 0 },
  TODAY,
  true,
);

function renderCalendar(over: Partial<DailyCalendarProps> = {}, loader: () => Promise<string> = () => Promise.resolve('grid')) {
  const props: DailyCalendarProps = {
    month: '2026-06',
    infos: INFOS,
    canPrev: true,
    canNext: false,
    onPrev: vi.fn(),
    onNext: vi.fn(),
    onPaywalledSelect: vi.fn(),
    showPaywallLegend: true,
    ...over,
  };
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <DailyCalendar {...props} /> });
  const play = createRoute({
    getParentRoute: () => root,
    path: '/play',
    component: () => <div>play</div>,
    validateSearch: (s: Record<string, unknown>): { date?: string } => (typeof s.date === 'string' ? { date: s.date } : {}),
    loaderDeps: ({ search }) => ({ date: search.date }),
    loader,
    staleTime: PlayRoute.options.staleTime,
  });
  const router = createRouter({
    routeTree: root.addChildren([index, play]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return { props, router, ...render(<RouterProvider router={router as never} />) };
}

describe('DailyCalendar', () => {
  it('labels playable days by status and navigates a past day to /play with its date', async () => {
    const { router } = renderCalendar();
    expect(await screen.findByRole('link', { name: 'Revoir — Lundi 29 juin' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reprendre — Dimanche 28 juin — 30 %' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Reprendre — Dimanche 28 juin — 30 %' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
    expect(router.state.location.search).toEqual({ date: '2026-06-28' });
  });

  it('starts loading a grid when its day is touched and does not load it again on the tap', async () => {
    const loader = vi.fn(() => Promise.resolve('grid'));
    const { router } = renderCalendar({}, loader);
    const day = await screen.findByRole('link', { name: 'Reprendre — Dimanche 28 juin — 30 %' });
    expect(loader).not.toHaveBeenCalled();
    fireEvent.touchStart(day);
    await waitFor(() => expect(loader).toHaveBeenCalledTimes(1));
    expect(router.state.location.pathname).toBe('/');
    fireEvent.click(day);
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('sends today to /play without a date param', async () => {
    const { router } = renderCalendar();
    fireEvent.click(await screen.findByRole('link', { name: 'Commencer — Mardi 30 juin' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
    expect(router.state.location.search).toEqual({});
  });

  it('opens the paywall handler for a locked day instead of navigating', async () => {
    const { props } = renderCalendar();
    fireEvent.click(await screen.findByRole('button', { name: "Grille réservée à l’abonnement — Lundi 1 juin" }));
    expect(props.onPaywalledSelect).toHaveBeenCalledOnce();
  });

  it('keeps a started grid playable in the middle of a paywalled range and splits the band around it', async () => {
    // 9-12 juin, all past the free window; 11 juin is started by the player and splits the band.
    const infos = deriveDayInfos(
      [summary('2026-06-09', 'pw-0'), summary('2026-06-10', 'pw-a'), summary('2026-06-11', 'kept'), summary('2026-06-12', 'pw-b')],
      (id) => (id === 'kept' ? { locked: 0, filled: 3 } : { locked: 0, filled: 0 }),
      TODAY,
      true,
    );
    renderCalendar({ infos });
    expect(await screen.findByRole('button', { name: "Grille réservée à l’abonnement — Mercredi 10 juin" })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Reprendre — Jeudi 11 juin — 30 %' })).toBeTruthy();
    // Cap classes derive from paywalled neighbours: 9 = run start (left cap), 10 = run end (right cap),
    // 12 = isolated (both caps). jsdom applies no stylesheets, so assert on the class sets.
    const classesOf = (re: RegExp) => new Set(screen.getByRole('button', { name: re }).className.split(' '));
    const start = classesOf(/9 juin/);
    const end = classesOf(/10 juin/);
    const isolated = classesOf(/12 juin/);
    expect(start).not.toEqual(end);
    expect(isolated).toEqual(new Set([...start, ...end]));
  });

  it('drops the paywall key for a subscriber (showPaywallLegend=false)', async () => {
    renderCalendar({ showPaywallLegend: false });
    await screen.findByRole('button', { name: 'Mois précédent' });
    expect(screen.getByText('à jouer', { exact: false })).toBeTruthy();
    expect(screen.queryByText(/réservées à l’abonnement/)).toBeNull();
  });

  it('renders days without a grid as non-interactive and clamps month nav', async () => {
    renderCalendar();
    await screen.findByRole('button', { name: 'Mois précédent' });
    expect(screen.queryByRole('link', { name: /15 juin/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /15 juin/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mois précédent' })).not.toBeDisabled();
    expect(screen.getByRole('button', { name: 'Mois suivant' })).toBeDisabled();
  });

  it('is axe-clean (ADR-0050)', async () => {
    const { container } = renderCalendar();
    await screen.findByRole('button', { name: 'Mois précédent' });
    await expectAxeClean(container);
  });
});
