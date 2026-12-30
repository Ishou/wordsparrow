import { fireEvent, render, screen } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { DayCell } from '@/ui/home/DayCell';
import { HomeFooterLinks } from '@/ui/home/HomeFooterLinks';
import { ModeCards } from '@/ui/home/ModeCards';
import { StartedGridCard } from '@/ui/home/StartedGridCard';
import { WeekStrip } from '@/ui/home/WeekStrip';
import type { WeekDay } from '@/ui/home/homeModel';
import { expectAxeClean } from '@/test/a11y';

async function show(node: ReactNode) {
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main>{node}</main> }), history: createMemoryHistory() });
  const view = render(<RouterProvider router={router} />);
  await screen.findByRole('main');
  return view;
}

const day = (num: number, over: Partial<WeekDay> = {}): WeekDay => ({
  iso: `2026-12-${num}`, letter: 'L', num, label: `Jour ${num} décembre`, today: false, status: 'none', pct: 0, available: true, ...over,
});

describe('WeekStrip', () => {
  const days = [
    day(21, { status: 'solved', pct: 100 }),
    day(22, { status: 'started', pct: 62 }),
    day(23),
    day(20, { status: 'helped', pct: 100 }),
    day(24, { available: false }),
    day(27, { today: true }),
  ];

  it('names each day with its state and links to its grid', async () => {
    const { container } = await show(<WeekStrip days={days} />);
    expect(screen.getByRole('link', { name: 'Jour 21 décembre — terminée' })).toHaveAttribute('href', '/play?date=2026-12-21');
    expect(screen.getByRole('link', { name: 'Jour 22 décembre — commencée — 62 %' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Jour 20 décembre — terminée avec une aide, en bourgeon' }).querySelector('[data-sepals]')).not.toBeNull();
    expect(container.querySelectorAll('[data-sepals]')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Jour 27 décembre (aujourd’hui) — à jouer' })).toHaveAttribute('href', '/play');
    await expectAxeClean(container);
  });

  it('offers no link for a day without a grid', async () => {
    await show(<WeekStrip days={days} />);
    expect(screen.queryByRole('link', { name: /24/ })).toBeNull();
    expect(screen.getByText('24')).toBeInTheDocument();
  });
});

describe('DayCell', () => {
  it('opens the offer for a day kept for subscribers', async () => {
    const onLocked = vi.fn();
    await show(<DayCell day={day(23)} onLocked={onLocked} />);
    fireEvent.click(screen.getByRole('button', { name: 'Jour 23 décembre — réservée aux abonnés' }));
    expect(onLocked).toHaveBeenCalledOnce();
  });
});

describe('StartedGridCard', () => {
  it.each([
    [{ kind: 'daily', date: '2026-12-26', title: 'Samedi 26', pct: 62 }, 'Samedi 26, solution disponible, 62 %', '/play?date=2026-12-26'],
    [{ kind: 'daily', date: '2026-12-27', today: true, title: 'Dimanche 27', pct: 5 }, 'Dimanche 27, grille du jour, 5 %', '/play'],
    [{ kind: 'custom', puzzleId: 'abc', title: '11 × 11', pct: 35 }, '11 × 11, sur mesure, 35 %', '/play?grille=abc'],
    [{ kind: 'daily', date: '2026-12-25', title: 'Vendredi 25', pct: 0 }, 'Vendredi 25, grille du jour, À jouer', '/play?date=2026-12-25'],
  ] as const)('names the grid and leads to it (%#)', async (grid, name, href) => {
    await show(<StartedGridCard grid={grid} />);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });
});

describe('ModeCards', () => {
  it('leads to the ways to play together, alone, and to write a grid', async () => {
    const onTogether = vi.fn();
    const { container } = await show(<ModeCards onTogether={onTogether} guest={false} locked={false} />);
    fireEvent.click(screen.getByRole('button', { name: /Joue à plusieurs/ }));
    expect(onTogether).toHaveBeenCalledOnce();
    expect(screen.getByRole('link', { name: 'Rejoins un ami' })).toHaveAttribute('href', '/join');
    expect(screen.getByRole('link', { name: /Joue à l’infini/ })).toHaveAttribute('href', '/sur-mesure');
    expect(screen.getByRole('link', { name: /Compose ta grille/ })).toHaveAttribute('href', '/creer');
    const names = [...container.querySelectorAll('a, button')].map((card) => card.textContent);
    expect(names).toEqual([/^Joue à plusieurs/, /^Rejoins un ami/, /^Joue à l’infini/, /^Compose ta grille/].map((name) => expect.stringMatching(name)));
    await expectAxeClean(container);
  });

  it('puts the same lock on both pages kept for subscribers, which show what they bring', async () => {
    await show(<ModeCards guest locked />);
    expect(screen.getByRole('link', { name: /Joue à l’infini.*réservé aux abonnés/ })).toHaveAttribute('href', '/sur-mesure');
    expect(screen.getByRole('link', { name: /Compose ta grille.*réservé aux abonnés/ })).toHaveAttribute('href', '/creer');
    expect(screen.queryByRole('button', { name: /Joue à plusieurs/ })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Rejoins un ami' })).toBeNull();
  });
});

describe('HomeFooterLinks', () => {
  it('links the legal pages and the help', async () => {
    await show(<HomeFooterLinks />);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/confidentialite', '/mentions-legales', '/conditions-abonnement', '/aide']);
  });

  it('leaves the help out where the page already leads to it', async () => {
    await show(<HomeFooterLinks help={false} />);
    expect(screen.queryByRole('link', { name: 'Aide' })).toBeNull();
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });
});
