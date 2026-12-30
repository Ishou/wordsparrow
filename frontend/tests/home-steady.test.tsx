import { act, render, screen, waitFor, within } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, CustomPuzzleSummary, DailySummary, PuzzleRepository } from '@/application';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import { keptGames, rememberSharedGame, type HomeMemory, type KeptHome } from '@/application/session/HomeMemory';
import type { Puzzle } from '@/domain';
import type { Pseudonym, SessionId } from '@/domain/game';
import { AuthProvider } from '@/ui/components/auth';
import { ToastProvider } from '@/ui/components/primitives';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { signedOutAuthClient } from '@/test/auth';
import { fakeProgressSync } from './fixtures/fakeProgressSync';
import { createInMemorySoloEntriesStore } from './fixtures/inMemorySoloEntriesStore';

const daily = (day: number): DailySummary => ({ id: `d-${day}`, date: `2026-12-${String(day).padStart(2, '0')}`, gridNumber: day, difficulty: null, totalLetterCells: 4 });
const DAYS = Array.from({ length: 27 }, (_, i) => daily(27 - i));
const today = { id: 'd-27', cells: Array.from({ length: 4 }, (_, col) => ({ kind: 'letter', position: { row: 0, col } })) } as unknown as Puzzle;
const custom: CustomPuzzleSummary = { id: 'c-1', width: 11, height: 11, confirmWords: true, totalLetterCells: 10, createdAt: '2026-12-26T10:00:00Z' };
const game = (id: string): LobbySummary => ({ id, code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 11, height: 11 }, playerCount: 1, connectedCount: 0, lastActivityAt: '2026-12-26T10:00:00Z', progress: { solvedCells: 1, totalCells: 10 }, ownerless: false, owned: true, players: [{ pseudonym: 'Mésange', self: true }] }) as unknown as LobbySummary;
const player = { userId: 'u-1', displayName: 'Mésange', role: 'player' as const, capabilities: ['grilles:all'] };

function gate<T>() {
  let answer!: (value: T) => void;
  let fail!: (cause: Error) => void;
  const promise = new Promise<T>((resolve, reject) => { answer = resolve; fail = reject; });
  return { promise, answer: (value: T) => act(async () => answer(value)), fail: () => act(async () => fail(new Error('offline'))) };
}

function memory(kept: KeptHome | null = null): HomeMemory & { kept: KeptHome | null } {
  const self = {
    kept,
    load: () => self.kept,
    remember: (part: Partial<KeptHome>) => { self.kept = { ...(self.kept ?? { player: null, subscriber: false, dailies: [], customs: [] }), ...part }; },
  };
  return self;
}

/** The home of a subscriber with three grids to finish on this device, every source answering when told to. */
function open(homeMemory: HomeMemory, signedInAs: string | null | undefined = 'Mésange', solo: ReadonlyArray<number> = [26, 5, 4]) {
  const whoami = gate<Awaited<ReturnType<AuthClient['whoami']>>>();
  const newest = gate<null>();
  const oldest = gate<null>();
  const customs = gate<ReadonlyArray<CustomPuzzleSummary>>();
  const games = gate<ReadonlyArray<LobbySummary>>();
  const fetchDaily = gate<Puzzle>();
  const store = createInMemorySoloEntriesStore();
  for (const day of solo) store.save(`d-${day}`, 0, 0, 'A');
  const sync = fakeProgressSync();
  sync.hasCaughtUp.mockReturnValue(false);
  const repo: PuzzleRepository = {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: () => fetchDaily.promise,
    listDailySummaries: ({ to } = {}) => (to === '2026-12-27'
      ? newest.promise.then(() => ({ items: DAYS.slice(0, 10), hasMore: true }))
      : oldest.promise.then(() => ({ items: DAYS.slice(10), hasMore: false }))),
  };
  const listMyLobbiesForUser = vi.fn(() => games.promise);
  const lobbyClient = { listMyLobbiesForUser, listMyLobbies: listMyLobbiesForUser } as unknown as LobbyClient;
  const customPuzzles = { list: () => customs.promise } as unknown as CustomPuzzles;
  const getSession = () => ({ sessionId: 's' as SessionId, pseudonym: 'Mésange' as Pseudonym });
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <HomeScreen puzzleRepository={repo} soloEntriesStore={store} customPuzzles={customPuzzles} lobbyClient={lobbyClient} getSession={getSession} progressSyncService={sync} homeMemory={homeMemory} /> });
  const router = createRouter({ routeTree: root.addChildren([index]), history: createMemoryHistory() });
  const { unmount } = render(
    <AuthProvider authClient={{ ...signedOutAuthClient(), whoami: () => whoami.promise }} getPseudonym={() => 'Mésange'} signInMemory={{ load: () => signedInAs, remember: () => {} }}>
      <ToastProvider><RouterProvider router={router as never} /></ToastProvider>
    </AuthProvider>,
  );
  const catchUp = () => act(async () => { sync.hasCaughtUp.mockReturnValue(true); sync.announce(); });
  return { whoami, newest, oldest, customs, games, fetchDaily, catchUp, unmount, listMyLobbiesForUser };
}

const section = (name: string | RegExp) => screen.queryByRole('heading', { name })?.closest('section') ?? null;
const cards = () => [...(section(/^À (finir|jouer)$/)?.querySelectorAll('li a') ?? [])].map((a) => a.getAttribute('href'));
const seeAll = () => section(/^À (finir|jouer)$/)?.querySelector('a[href="/grilles/a-finir"]')?.textContent;
const FINAL = ['/play?grille=c-1', '/play?date=2026-12-26', '/play?date=2026-12-05', '/play?date=2026-12-04'];

async function settle(home: ReturnType<typeof open>) {
  await home.whoami.answer(player);
  await home.newest.answer(null);
  await home.oldest.answer(null);
  await home.customs.answer([custom]);
  await home.games.answer([game('a'), game('b'), game('c')]);
  await home.fetchDaily.answer(today);
  await home.catchUp();
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-27T14:00:00Z') });
});
afterEach(() => vi.useRealTimers());

it.each([['a player without the subscription', 'u-1', false, true], ['a subscriber', 'u-1', true, false], ['a guest', null, false, true]])('shows at once the lock %s had last time', async (_who, known, subscriber, locked) => {
  open(memory({ player: known, subscriber, dailies: [], customs: [] }));
  const card = await screen.findByRole(locked ? 'button' : 'link', { name: /Joue à l’infini/ });
  expect(within(card).queryByRole('img', { name: 'réservé aux abonnés' }) !== null).toBe(locked);
});

describe('the home while its sources answer one after the other', () => {
  it('shows the grids and their number only once the last one has', async () => {
    const home = open(memory());
    for (const next of [() => home.newest.answer(null), () => home.oldest.answer(null), () => home.whoami.answer(player), () => home.customs.answer([custom])]) {
      await next();
      await screen.findByRole('heading', { name: 'À finir' });
      expect(cards()).toEqual([]);
      expect(seeAll() ?? 'Voir les').toBe('Voir les');
    }
    await home.catchUp();
    expect(seeAll()).toBe('Voir les 4');
    expect(cards()).toEqual(FINAL);
  });

  it('has its final shape from the first frame of the next visit', async () => {
    const kept = memory();
    const first = open(kept);
    await settle(first);
    await waitFor(() => expect(kept.kept?.customs).toEqual([custom]));
    first.unmount();

    const home = open(kept);
    await screen.findByRole('heading', { name: 'Cette semaine' });
    const shape = () => ({ cards: cards(), games: section('Tes parties') !== null });
    expect(shape()).toEqual({ cards: FINAL, games: true });
    expect(within(section('Tes parties')!).queryAllByRole('listitem')).toHaveLength(0);
    expect(seeAll()).toBe('Voir les');
    for (const next of [() => home.newest.answer(null), () => home.whoami.answer(player), () => home.oldest.answer(null), () => home.customs.answer([custom]), () => home.fetchDaily.answer(today), () => home.catchUp()]) {
      await next();
      expect(shape()).toEqual({ cards: FINAL, games: true });
    }
    expect(seeAll()).toBe('Voir les 4');
    await home.games.answer([game('a'), game('b'), game('c')]);
    expect(within(section('Tes parties')!).getAllByRole('listitem')).toHaveLength(2);
  });

  it('drops a kept custom grid the account no longer has, and never shows it to somebody else', async () => {
    const kept = memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [custom] });
    const home = open(kept);
    await waitFor(() => expect(cards()[0]).toBe('/play?grille=c-1'));
    await home.whoami.answer({ ...player, userId: 'u-2' });
    expect(cards()).not.toContain('/play?grille=c-1');
    home.unmount();
    const guest = open(kept, null);
    await screen.findByRole('heading', { name: 'Cette semaine' });
    expect(cards()).not.toContain('/play?grille=c-1');
    guest.unmount();
  });

  it('gives up on a source that never answers', async () => {
    const home = open(memory());
    await home.newest.answer(null);
    await home.oldest.answer(null);
    await waitFor(() => expect(seeAll()).toBe('Voir les'));
    act(() => void vi.advanceTimersByTime(8_000));
    expect(seeAll()).toBe('Voir tout');
    await home.whoami.answer(player);
    await home.customs.fail();
    await home.catchUp();
    expect(seeAll()).toBe('Voir les 3');
  });

  it('gives games no more room than was kept, and remembers how many to expect and until when', async () => {
    const kept = memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [], games: { width: 0, rows: [60], seeAll: false } });
    const home = open(kept);
    await home.whoami.answer(player);
    const over = { ...game('b'), state: 'COMPLETED' } as LobbySummary;
    await home.games.answer([game('a'), over]);
    expect(within(section('Tes parties')!).getAllByRole('listitem')).toHaveLength(1);
    expect(within(section('Tes parties')!).getByRole('link', { name: 'Voir les 2' })).toBeInTheDocument();
    expect(kept.kept?.games).toMatchObject({ seeAll: false, until: [null, Date.parse('2027-01-02T10:00:00Z')] });
    expect(kept.kept?.games?.rows).toHaveLength(2);
    home.unmount();

    vi.setSystemTime(new Date('2027-01-02T10:00:00Z'));
    expect(keptGames(kept, Date.now())?.rows).toHaveLength(1);
  });

  it('puts games nobody expected under the rest', async () => {
    const home = open(memory());
    await settle(home);
    const titles = [...document.querySelectorAll('h2')].map((title) => title.textContent);
    expect(titles.at(-1)).toBe('Tes parties');
  });

  it('says that the games are out of reach where they were expected', async () => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [], games: { width: window.innerWidth, rows: [60, 80], seeAll: false } }));
    await home.whoami.answer(player);
    await home.games.fail();
    expect(screen.getByText('Impossible de charger tes parties.')).toBeInTheDocument();
    act(() => screen.getByRole('button', { name: 'Réessayer' }).click());
    expect(home.listMyLobbiesForUser).toHaveBeenCalledTimes(2);
  });

  it.each([[null, true, true], [502, true, false], [503, true, false], [504, true, false], [500, false, false], [401, false, false]])('after a failure with status %s, asks again quietly: %s (« Réessayer » focused: %s)', async (status, again, focused) => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [], games: { width: window.innerWidth, rows: [60, 80], seeAll: false } }));
    const away = () => Promise.reject(new LobbyClientError({ kind: 'upstream-unavailable', status, problem: null, message: 'away' }));
    home.listMyLobbiesForUser.mockImplementation(away);
    await home.whoami.answer(player);
    const message = () => screen.queryByText('Impossible de charger tes parties.');
    expect(message() !== null).toBe(!again);
    await act(() => vi.advanceTimersByTimeAsync(40_000));
    expect(message() !== null).toBe(!again);
    expect(home.listMyLobbiesForUser.mock.calls.length > 1).toBe(again);
    if (!again) return;
    await act(() => vi.advanceTimersByTimeAsync(6_000));
    expect(message()).toBeInTheDocument();
    const before = home.listMyLobbiesForUser.mock.calls.length;
    await act(async () => void window.dispatchEvent(new Event('online')));
    expect(home.listMyLobbiesForUser).toHaveBeenCalledTimes(before + 1);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    const button = screen.getByRole('button', { name: 'Réessayer' });
    if (focused) button.focus();
    home.listMyLobbiesForUser.mockResolvedValue([game('a')]);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    expect(message()).toBeNull();
    expect(within(section('Tes parties')!).getAllByRole('listitem')).toHaveLength(1);
    expect(document.activeElement).toBe(focused ? screen.getByRole('heading', { name: 'Tes parties' }) : document.body);
  });

  it('sends the focus to the title of the page when there is no game after all', async () => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [], games: { width: window.innerWidth, rows: [60], seeAll: false } }));
    await home.whoami.answer(player);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    screen.getByRole('button', { name: 'Réessayer' }).focus();
    await home.games.answer([]);
    expect(section('Tes parties')).toBeNull();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });

  it('gives the placeholder another chance when the player asks again', async () => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [], games: { width: window.innerWidth, rows: [60], seeAll: false } }));
    await home.whoami.answer(player);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    act(() => screen.getByRole('button', { name: 'Réessayer' }).click());
    expect(screen.queryByText('Impossible de charger tes parties.')).toBeNull();
    expect(within(section('Tes parties')!).getByRole('status')).toHaveTextContent('Chargement des parties');
  });

  it('keeps the player’s home when the server cannot be reached', async () => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS, customs: [custom], today: { iso: '2026-12-27', id: 'd-27', total: 4 } }));
    await home.newest.fail();
    await home.whoami.fail();
    await home.fetchDaily.fail();
    expect(cards()).toEqual(FINAL);
    expect(screen.getByRole('link', { name: 'Jouer la grille du jour' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ton espace, Mésange' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Garde tes grilles/ })).toBeNull();
  });

  it('shows a guest who only played shared games their games, from the first frame', async () => {
    const kept = memory();
    rememberSharedGame(kept);
    const home = open(kept, null, []);
    const shape = () => [...document.querySelectorAll('h1, h2')].map((title) => title.textContent);
    await screen.findByRole('heading', { name: 'Tes parties' });
    expect(screen.queryByRole('link', { name: 'Comment on joue' })).toBeNull();
    const first = shape();
    await home.whoami.answer(null);
    expect(shape()).toEqual(first);
    await home.games.answer([game('a')]);
    expect(shape()).toEqual(first);
    expect(within(section('Tes parties')!).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Garde tes grilles/ })).toBeInTheDocument();
  });

  it('keeps the player’s home for a guest whose games are all gone', async () => {
    const kept = memory();
    rememberSharedGame(kept);
    for (const visit of ['first', 'next']) {
      const home = open(kept, null, []);
      await screen.findByRole('heading', { name: 'Cette semaine' });
      expect(section('Tes parties') !== null).toBe(visit === 'first');
      await home.whoami.answer(null);
      await home.games.answer([]);
      expect(section('Tes parties')).toBeNull();
      expect(section('Cette semaine')).not.toBeNull();
      home.unmount();
    }
  });

  it('keeps nothing for a visitor', async () => {
    const kept = memory();
    const remember = vi.spyOn(kept, 'remember');
    const store = createInMemorySoloEntriesStore();
    const repo: PuzzleRepository = { fetchById: () => Promise.reject(new Error('unused')), fetchDaily: async () => today, listDailySummaries: async () => ({ items: DAYS, hasMore: false }) };
    const root = createRootRoute({ component: () => <HomeScreen puzzleRepository={repo} soloEntriesStore={store} homeMemory={kept} /> });
    render(<AuthProvider authClient={signedOutAuthClient()} getPseudonym={() => 'Mésange'}><RouterProvider router={createRouter({ routeTree: root, history: createMemoryHistory() }) as never} /></AuthProvider>);
    await screen.findByRole('link', { name: 'Jouer celle du jour' });
    await act(async () => {});
    expect(remember).not.toHaveBeenCalled();
  });
});
