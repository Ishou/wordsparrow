import type { ComponentProps } from 'react';
import { RouterProvider, createMemoryHistory, createRootRoute, createRouter } from '@tanstack/react-router';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { LobbySummary } from '@/application/game';
import { expectAxeClean } from '@/test/a11y';
import type { ResumeEntry } from '@/ui/resume/resumeModel';
import { ResumeSection } from '@/ui/resume/ResumeSection';

const grid = (day: number): ResumeEntry => ({ kind: 'grid', key: `d${day}`, at: day, grid: { kind: 'daily', date: `2026-12-${day}`, title: `Jour ${day}`, pct: 40 } });
const custom: ResumeEntry = { kind: 'grid', key: 'c1', at: 1, grid: { kind: 'custom', puzzleId: 'c1', title: '9 × 7', pct: 20, playedAt: Date.now() } };
const received: ResumeEntry = { kind: 'grid', key: 'r1', at: 1, grid: { kind: 'received', puzzleId: 'r1', title: '11 × 9', pct: 25, at: 1 } };
const game = (over: Partial<LobbySummary> = {}): ResumeEntry => ({
  kind: 'game', key: 'g1', at: 1,
  game: { id: 'g1', state: 'IN_PROGRESS', playerCount: 3, lastActivityAt: new Date().toISOString(), progress: { solvedCells: 1, totalCells: 4 }, players: [{ pseudonym: 'Mésange', self: true }, { pseudonym: 'Léa', self: false }], ...over } as unknown as LobbySummary,
});

async function show(over: Partial<ComponentProps<typeof ResumeSection>> & { entries?: ReadonlyArray<ResumeEntry>; place?: number }) {
  const { entries = [], place = null, ...props } = over;
  const node = <ResumeSection resume={{ entries, waiting: false, place }} count={entries.length} countState="known" expected={5} {...props} />;
  const router = createRouter({ routeTree: createRootRoute({ component: () => <main>{node}</main> }), history: createMemoryHistory() });
  render(<RouterProvider router={router as never} />);
  return screen.findByRole('main');
}

it('gives grids and games the same card, each leading back to where it is played', async () => {
  const main = await show({ entries: [game(), grid(26), custom, received] });
  expect(screen.getByRole('link', { name: 'Grille reçue, 11 × 9 25 %' })).toHaveAttribute('href', '/pour-toi/r1');
  expect(screen.getByRole('link', { name: 'Avec Léa 25 %, aujourd’hui' })).toHaveAttribute('href', '/lobby/g1');
  expect(screen.getByRole('link', { name: 'Jour 26 40 %, solution disponible' })).toHaveAttribute('href', '/play?date=2026-12-26');
  expect(screen.getByRole('link', { name: 'Sur mesure, 9 × 7 20 %, aujourd’hui' })).toHaveAttribute('href', '/play?grille=c1');
  await expectAxeClean(main);
});

it('claims a game without a host instead of opening it', async () => {
  const claim = vi.fn();
  await show({ entries: [game({ ownerless: true })], games: { failed: false, retry: vi.fn(), claim } });
  fireEvent.click(screen.getByRole('button', { name: /sans hôte/ }));
  expect(claim).toHaveBeenCalledWith('g1');
});

it('keeps four lines for a computer when there are more than five, and none to spare when there are five', async () => {
  const shown = (main: HTMLElement) => main.querySelectorAll('li:not([aria-hidden]):not([data-beyond])').length;
  expect(shown(await show({ entries: [26, 25, 24, 23, 22].map(grid) }))).toBe(5);
  document.body.replaceChildren();
  expect(shown(await show({ entries: [26, 25, 24, 23, 22, 21].map(grid) }))).toBe(4);
});

it('waits in the shape it will have: four lines and « Voir les N » under them when more than five are expected', async () => {
  const waiting = { entries: [], waiting: true, place: null };
  const under = (main: HTMLElement) => [main.querySelectorAll('li:not([data-beyond])').length, main.querySelectorAll('ul ~ a').length];
  expect(under(await show({ resume: waiting, count: 7, countState: 'waiting', expected: 6 }))).toEqual([4, 1]);
  document.body.replaceChildren();
  expect(under(await show({ resume: waiting, count: 5, countState: 'waiting', expected: 5 }))).toEqual([5, 0]);
});

it('says in the place of the games that they are out of reach', async () => {
  const retry = vi.fn();
  await show({ entries: [grid(26), grid(25)], place: 1, games: { failed: true, retry, claim: vi.fn() } });
  const places = screen.getAllByRole('listitem');
  expect(places[1]).toHaveTextContent('Impossible de charger tes parties.');
  fireEvent.click(within(places[1]!).getByRole('button', { name: 'Réessayer' }));
  expect(retry).toHaveBeenCalledOnce();
});

it('says so when nothing came in the room that was kept', async () => {
  await show({});
  expect(screen.getByText('Aucune grille en cours')).toBeInTheDocument();
});
