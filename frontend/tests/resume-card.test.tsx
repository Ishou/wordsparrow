import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { GridCard } from '@/ui/grids/GridCard';
import type { ResumeGrid } from '@/ui/home/homeModel';

const NOW = new Date('2026-12-28T15:00:00');
const played = (day: string) => new Date(`2026-${day}T12:00:00`).getTime();

it.each<[ResumeGrid, string, string]>([
  [{ kind: 'daily', date: '2026-12-26', title: 'Samedi 26', pct: 62 }, 'Samedi 26 décembre 62 %, solution disponible', '/play?date=2026-12-26'],
  [{ kind: 'daily', date: '2026-12-28', today: true, title: 'Lundi 28', pct: 5 }, 'Lundi 28 décembre 5 %', '/play'],
  [{ kind: 'daily', date: '2026-12-25', title: 'Vendredi 25', pct: 0 }, 'Vendredi 25 décembre À jouer', '/play?date=2026-12-25'],
  [{ kind: 'custom', puzzleId: 'abc', title: '11 × 11', pct: 35, playedAt: played('12-27') }, 'Sur mesure, 11 × 11 35 %, hier', '/play?grille=abc'],
  [{ kind: 'custom', puzzleId: 'abc', title: '11 × 11', pct: 35 }, 'Sur mesure, 11 × 11 35 %', '/play?grille=abc'],
  [{ kind: 'received', puzzleId: 'abc', title: '9 × 7', pct: 20, at: 1, playedAt: played('10-05') }, 'Grille reçue, 9 × 7 20 %, 5 octobre', '/pour-toi/abc'],
])('says how far a grid is, then when it was played unless its name is a date (%#)', async (grid, name, href) => {
  const router = createRouter({ routeTree: createRootRoute({ component: () => <GridCard grid={grid} now={NOW} todayIso="2026-12-28" /> }), history: createMemoryHistory() });
  render(<RouterProvider router={router as never} />);
  expect(await screen.findByRole('link', { name })).toHaveAttribute('href', href);
});
