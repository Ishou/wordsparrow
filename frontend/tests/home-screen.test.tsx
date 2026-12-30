import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Puzzle } from '@/domain';
import type { CustomPuzzles, DailySummary, PuzzleRepository } from '@/application';
import type { AuthClient } from '@/application/auth';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import { AuthProvider } from '@/ui/components/auth';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { signedOutAuthClient } from '@/test/auth';
import { expectAxeClean } from '@/test/a11y';

const summary = (date: string): DailySummary => ({ id: `id-${date}`, date, gridNumber: 1, difficulty: null, totalLetterCells: 4 });
const TODAY = '2026-12-27';
const WEEK = ['2026-12-24', '2026-12-25', '2026-12-26', TODAY].map(summary);
const todayGrid = {
  id: `id-${TODAY}`,
  cells: Array.from({ length: 4 }, (_, col) => ({ kind: 'letter', position: { row: 0, col }, entry: '' })),
} as unknown as Puzzle;

/** Letters typed and letters confirmed, by date. */
type Progress = Record<string, readonly [filled: number, locked: number]>;

function storeWith(progress: Progress): SoloEntriesStore {
  const of = (id: string) => progress[id.replace('id-', '')] ?? [0, 0];
  return {
    load: (id) => Array.from({ length: of(id)[0] }, (_, column) => ({ row: 0, column, letter: 'A' })),
    save: () => {},
    loadLockedCells: (id) => Array.from({ length: of(id)[1] }, (_, column) => ({ row: 0, column })),
    lockCell: () => {},
    loadHintsUsed: () => 0,
    recordHintUsed: () => {},
    loadElapsed: () => 872,
    saveElapsed: () => {},
    clearForPuzzle: () => {},
  };
}

function show({ progress = {}, fetchDaily = () => Promise.resolve(todayGrid), name, whoami, items = WEEK, customPuzzles }: {
  progress?: Progress;
  fetchDaily?: PuzzleRepository['fetchDaily'];
  name?: string;
  whoami?: AuthClient['whoami'];
  items?: ReadonlyArray<DailySummary>;
  customPuzzles?: CustomPuzzles;
} = {}) {
  const repo: PuzzleRepository = {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily,
    listDailySummaries: () => Promise.resolve({ items, hasMore: false }),
  };
  const authClient: AuthClient = name ? { ...signedOutAuthClient(), whoami: async () => ({ userId: 'u-1', displayName: name, role: 'player', capabilities: [] }) } : { ...signedOutAuthClient(), ...(whoami ? { whoami } : {}) };
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <HomeScreen puzzleRepository={repo} soloEntriesStore={storeWith(progress)} customPuzzles={customPuzzles} /> });
  const router = createRouter({ routeTree: root.addChildren([index]), history: createMemoryHistory() });
  return render(
    <AuthProvider authClient={authClient} getPseudonym={() => 'Lapin 1'}>
      <RouterProvider router={router as never} />
    </AuthProvider>,
  );
}

const link = (name: string | RegExp) => screen.findByRole('link', { name });

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(`${TODAY}T14:00:00Z`));
});
afterEach(() => vi.useRealTimers());

describe('HomeScreen', () => {
  it('links to the page of all that was begun as soon as there are two', async () => {
    const { unmount } = show({ progress: { [TODAY]: [4, 4], '2026-12-26': [2, 0] } });
    expect(await link('Vendredi 25 À jouer')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Voir les/ })).toBeNull();
    unmount();
    show({ progress: { [TODAY]: [4, 4], '2026-12-26': [2, 0], '2026-12-25': [1, 0], '2026-12-24': [1, 0] } });
    expect(await link('Voir les 3')).toHaveAttribute('href', '/grilles/en-cours');
  });

  it('holds back a returning player’s page until the session is known', async () => {
    document.documentElement.dataset.returning = '';
    let answer: (whoami: null) => void = () => {};
    show({ whoami: () => new Promise<null>((resolve) => { answer = resolve; }) });
    await screen.findByRole('heading', { level: 1 });
    expect(document.documentElement.dataset.returning).toBe('');
    answer(null);
    await waitFor(() => expect(document.documentElement.dataset.returning).toBeUndefined());
  });

  it('tells a newcomer what the site is, without empty sections', async () => {
    const { container } = show();
    expect(await link('Jouer celle du jour')).toHaveAttribute('href', '/play');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Une grille de mots fléchés par jour');
    expect(screen.queryByText('Cette semaine')).toBeNull();
    expect(screen.queryByText('À finir')).toBeNull();
    expect(await link('Comment on joue')).toHaveAttribute('href', '/aide');
    fireEvent.click(screen.getByRole('button', { name: /Garde tes grilles/ }));
    expect(await screen.findByRole('dialog', { name: 'Garde tes grilles' })).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it('offers the daily grid and the unfinished ones', async () => {
    const { container } = show({ progress: { '2026-12-26': [2, 0], '2026-12-25': [4, 4] }, name: 'Lapin 1' });
    expect(await link('Jouer la grille du jour')).toHaveAttribute('href', '/play');
    expect(await link('Samedi 26 50 %, solution disponible')).toHaveAttribute('href', '/play?date=2026-12-26');
    expect(await link('Ton espace, Lapin 1')).toBeInTheDocument();
    expect(await link(/^Vendredi 25 décembre — terminée/)).toBeInTheDocument();
    await expectAxeClean(container);
  });

  it('goes back to the daily grid once it is started', async () => {
    show({ progress: { [TODAY]: [1, 0] } });
    expect(await link('Reprendre ma grille')).toHaveAttribute('href', '/play');
  });

  it('turns to another unfinished grid once the daily is done', async () => {
    show({ progress: { [TODAY]: [4, 4], '2026-12-26': [2, 0], '2026-12-25': [1, 0] } });
    expect(await link('Finir samedi 26')).toHaveAttribute('href', '/play?date=2026-12-26');
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Grille du jour terminée');
    expect(screen.getByText('Ton temps : 14 min 32')).toBeInTheDocument();
    expect(screen.getByText('Prochaine dans 10 h')).toBeInTheDocument();
    // The grid of the main button is not listed twice.
    expect(screen.queryByRole('link', { name: /^Samedi 26 (\d|À)/ })).toBeNull();
    expect(await link('Vendredi 25 25 %, solution disponible')).toBeInTheDocument();
  });

  it('proposes a missed day when nothing is left to finish', async () => {
    show({ progress: { [TODAY]: [4, 4] } });
    expect(await link('Jouer samedi 26')).toHaveAttribute('href', '/play?date=2026-12-26');
    expect(screen.getByRole('heading', { name: 'À rattraper' })).toBeInTheDocument();
    expect(await link('Vendredi 25 À jouer')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Samedi 26 (\d|À)/ })).toBeNull();
  });

  it('leads to the calendar when every grid is done', async () => {
    show({ progress: { [TODAY]: [4, 4] }, items: [summary(TODAY)] });
    expect(await link('Voir le calendrier')).toHaveAttribute('href', '/grilles');
    await waitFor(() => expect(screen.queryByText('À finir')).toBeNull());
    expect(screen.queryByText('À rattraper')).toBeNull();
  });

  it('lists the custom grids of the account, one opened and left without a letter included', async () => {
    const custom = { id: 'c-1', width: 11, height: 11, totalLetterCells: 10, createdAt: '2026-12-20T10:00:00Z' };
    show({ name: 'Lapin 1', progress: { 'c-1': [3, 0] }, customPuzzles: { list: async () => [custom, { ...custom, id: 'c-2', width: 7 }] } as unknown as CustomPuzzles });
    const card = await link('Sur mesure, 11 × 11 30 %');
    expect(card).toHaveAttribute('href', '/play?grille=c-1');
    expect(await link('Sur mesure, 7 × 11 À jouer')).toHaveAttribute('href', '/play?grille=c-2');
  });

  it('keeps the rest of the page when the daily grid is not there yet', async () => {
    show({ progress: { '2026-12-25': [4, 4] }, fetchDaily: () => Promise.resolve(null) });
    expect(await screen.findByRole('button', { name: 'Bientôt disponible' })).toBeDisabled();
    expect(within(screen.getByRole('main')).getByText('Cette semaine')).toBeInTheDocument();
  });

  it('retries after a failed load', async () => {
    const fetchDaily = vi.fn<PuzzleRepository['fetchDaily']>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(todayGrid);
    show({ progress: { '2026-12-26': [2, 0] }, fetchDaily });
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await link('Jouer la grille du jour')).toBeInTheDocument();
  });

  it('has no navigation bar', async () => {
    show();
    await link('Jouer celle du jour');
    expect(screen.getAllByRole('navigation').map((n) => n.getAttribute('aria-label'))).toEqual(['Liens légaux']);
    expect(screen.queryByRole('button', { name: 'Ouvrir le menu' })).toBeNull();
  });
});
