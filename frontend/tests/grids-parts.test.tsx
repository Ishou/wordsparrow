import { fireEvent, render, screen, within } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { GridsPage } from '@/ui/grids/GridsPage';
import { finishedCount, firstFreeDay, fullDay, monthName, shortDay } from '@/ui/grids/gridsText';
import { MonthCalendar } from '@/ui/grids/MonthCalendar';
import { UnfinishedCards } from '@/ui/grids/UnfinishedCards';
import type { StartedGrid } from '@/ui/home/homeModel';
import { deriveDayInfos } from '@/ui/v2/dailyCalendarModel';
import { expectAxeClean } from '@/test/a11y';

const TODAY = '2026-12-27';

async function show(node: ReactNode) {
  const router = createRouter({ routeTree: createRootRoute({ component: () => <>{node}</> }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findAllByRole('heading');
  return view;
}

describe('grid names', () => {
  it('shortens a day of this month and names the month of an older one', () => {
    expect(shortDay('2026-12-26', TODAY)).toBe('Sam.\u00a026');
    expect(shortDay('2026-11-01', TODAY)).toBe('1er\u00a0nov.');
  });

  it('adds the year only when it is another one', () => {
    expect(fullDay('2026-12-26', TODAY)).toBe('Samedi 26 décembre');
    expect(fullDay('2026-12-26', '2027-01-02')).toBe('Samedi 26 décembre 2026');
    expect(monthName('2026-12', TODAY)).toBe('Décembre');
    expect(monthName('2025-12', TODAY)).toBe('Décembre 2025');
  });

  it('counts the finished grids', () => {
    expect([0, 1, 14].map(finishedCount)).toEqual(['Pas encore de fleur', '1 grille fleurie', '14 grilles fleuries']);
  });
});

describe('MonthCalendar', () => {
  const filled: Record<string, number> = { '2026-12-27': 0, '2026-12-26': 6, '2026-12-24': 10, '2026-12-20': 0, '2026-12-19': 0, '2026-12-12': 3, '2026-11-30': 10 };
  const infos = (subscriber: boolean) => deriveDayInfos(
    Object.keys(filled).map((date) => ({ id: date, date, gridNumber: 1, difficulty: null, totalLetterCells: 10 })),
    (id) => ({ filled: filled[id], locked: filled[id] === 10 ? 10 : 0 }),
    TODAY,
    !subscriber,
  );
  const calendar = (over: Partial<Parameters<typeof MonthCalendar>[0]> = {}) => (
    <main><MonthCalendar month="2026-12" todayIso={TODAY} infos={infos(false)} onPrev={() => {}} onLocked={() => {}} {...over} /></main>
  );

  it('says the state of each day and counts the flowers of the month shown', async () => {
    const { container } = await show(calendar());
    expect(screen.getByRole('heading', { name: 'Décembre' })).toBeInTheDocument();
    expect(screen.getByText('1 grille fleurie')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jeudi 24 décembre — terminée' })).toHaveAttribute('href', '/play?date=2026-12-24');
    expect(screen.getByRole('link', { name: 'Samedi 26 décembre — commencée — 60 %' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Dimanche 27 décembre (aujourd’hui) — à jouer' })).toHaveAttribute('href', '/play');
    expect(screen.getAllByRole('columnheader')).toHaveLength(7);
    await expectAxeClean(container);
  });

  it('opens the offer from a day kept for subscribers and from the line below', async () => {
    const onLocked = vi.fn();
    await show(calendar({ onLocked }));
    // Seven days back is still free, and a grid started earlier stays open.
    expect(firstFreeDay(TODAY)).toBe('2026-12-20');
    expect(screen.getByRole('link', { name: /20 décembre/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /12 décembre/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Samedi 19 décembre — réservée aux abonnés' }));
    fireEvent.click(screen.getByRole('button', { name: /Les grilles d’avant le 20 décembre/ }));
    expect(onLocked).toHaveBeenCalledTimes(2);
  });

  it('shows a subscriber neither lock nor offer', async () => {
    await show(calendar({ infos: infos(true) }));
    expect(screen.queryByText('Abonnés')).toBeNull();
    expect(screen.getByRole('link', { name: 'Samedi 19 décembre — à jouer' })).toBeInTheDocument();
  });

  it('goes to the previous month and stops at the current one', async () => {
    const onPrev = vi.fn();
    await show(calendar({ onPrev }));
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }));
    expect(onPrev).toHaveBeenCalledOnce();
    expect(screen.getByRole('button', { name: 'Mois suivant' })).toBeDisabled();
  });
});

describe('UnfinishedCards', () => {
  const grids: ReadonlyArray<StartedGrid> = [
    { kind: 'daily', date: TODAY, today: true, title: 'Dimanche 27', pct: 5 },
    { kind: 'custom', puzzleId: 'abc', title: '11 × 11', pct: 35 },
    ...[26, 25, 24, 23, 22].map((n): StartedGrid => ({ kind: 'daily', date: `2026-12-${n}`, title: `Jour ${n}`, pct: 40 })),
  ];

  it('leads to each grid, and to the full list with its count', async () => {
    const { container } = await show(<main><UnfinishedCards grids={grids} todayIso={TODAY} /></main>);
    expect(within(screen.getByRole('list')).getAllByRole('link')).toHaveLength(6);
    expect(screen.getByRole('link', { name: 'Dimanche 27 décembre, grille du jour, 5 %' })).toHaveAttribute('href', '/play');
    expect(screen.getByRole('link', { name: '11 × 11, sur mesure, 35 %' })).toHaveAttribute('href', '/play?grille=abc');
    expect(screen.getByRole('link', { name: 'Voir les 7' })).toHaveAttribute('href', '/grilles/a-finir');
    await expectAxeClean(container);
  });

  it('has no full list to offer when both grids are in view', async () => {
    await show(<UnfinishedCards grids={grids.slice(0, 2)} todayIso={TODAY} />);
    expect(screen.queryByRole('link', { name: /Voir les/ })).toBeNull();
  });
});

describe('GridsPage', () => {
  it('has one title and a way back', async () => {
    const { container } = await show(<GridsPage wide title="Tes grilles" backTo="/">contenu</GridsPage>);
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Retour' })).toHaveAttribute('href', '/');
    await expectAxeClean(container);
  });
});
