import { act, render, screen, waitFor, within } from '@testing-library/react';
import { Outlet, RouterProvider, createMemoryHistory, createRootRoute, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, CustomPuzzleSummary, DailySummary, PuzzleRepository } from '@/application';
import type { AuthClient } from '@/application/auth';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import { rememberSharedGame, type HomeMemory, type KeptHome } from '@/application/session/HomeMemory';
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
    clear: () => { self.kept = null; },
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
  if (solo.length > 0) store.save('c-1', 0, 0, 'A');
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
  const claimOwnership = vi.fn(() => Promise.resolve({}));
  const lobbyClient = { claimOwnership, listMyLobbiesForUser, listMyLobbies: listMyLobbiesForUser } as unknown as LobbyClient;
  const customPuzzles = { list: () => customs.promise } as unknown as CustomPuzzles;
  const getSession = () => ({ sessionId: 's' as SessionId, pseudonym: 'Mésange' as Pseudonym });
  const root = createRootRoute({ component: () => <Outlet /> });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => <HomeScreen puzzleRepository={repo} soloEntriesStore={store} customPuzzles={customPuzzles} lobbyClient={lobbyClient} getSession={getSession} progressSyncService={sync} homeMemory={homeMemory} /> });
  const router = createRouter({ routeTree: root.addChildren([index]), history: createMemoryHistory() });
  const { unmount } = render(
    <AuthProvider authClient={{ ...signedOutAuthClient(), whoami: () => whoami.promise }} getPseudonym={() => 'Mésange'} signInMemory={{ load: () => (signedInAs === 'unknown' ? undefined : signedInAs), remember: () => {} }}>
      <ToastProvider><RouterProvider router={router as never} /></ToastProvider>
    </AuthProvider>,
  );
  const catchUp = () => act(async () => { sync.hasCaughtUp.mockReturnValue(true); sync.announce(); });
  return { whoami, newest, oldest, customs, games, fetchDaily, catchUp, unmount, listMyLobbiesForUser, claimOwnership, at: () => router.state.location.pathname };
}

const section = (name: string | RegExp) => screen.queryByRole('heading', { name })?.closest('section') ?? null;
const cards = () => [...(section('Reprends')?.querySelectorAll('li:not([aria-hidden]) a') ?? [])].map((a) => a.getAttribute('href'));
const seeAll = () => section('Reprends')?.querySelector('a[href="/grilles/en-cours"]')?.textContent;
const FINAL = ['/play?grille=c-1', '/play?date=2026-12-26', '/play?date=2026-12-05', '/play?date=2026-12-04'];
const GAMES = ['/lobby/a', '/lobby/b', '/lobby/c'];
const KEPT = { player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [] } as const;
const shape = () => ({ titles: [...document.querySelectorAll('h1, h2')].map((title) => title.textContent), resume: document.querySelector('[data-resume]')?.getAttribute('data-resume') });
const MESSAGE = 'Impossible de charger tes parties.';

const withLea = { ...game('a'), title: undefined, playerCount: 2, players: [{ pseudonym: 'Mésange', self: true }, { pseudonym: 'Léa', self: false, seat: 1 }] } as LobbySummary;
async function settle(home: ReturnType<typeof open>) {
  await home.whoami.answer(player);
  await home.newest.answer(null);
  await home.oldest.answer(null);
  await home.customs.answer([custom]);
  await home.games.answer([withLea, game('b'), { ...game('c'), title: 'Noël' } as LobbySummary]);
  await home.fetchDaily.answer(today);
  await home.catchUp();
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date('2026-12-27T14:00:00Z') });
});
afterEach(() => vi.useRealTimers());

it.each([['a player without the subscription', 'u-1', false, true], ['a subscriber', 'u-1', true, false], ['a guest', null, false, true]])('shows at once the lock %s had last time', async (_who, known, subscriber, locked) => {
  open(memory({ player: known, subscriber, dailies: [], customs: [] }));
  const card = await screen.findByRole('link', { name: /Joue à l’infini/ });
  expect(within(card).queryByRole('img', { name: 'réservé aux abonnés' }) !== null).toBe(locked);
});

describe('the home while its sources answer one after the other', () => {
  it('shows the grids and their number only once the last one has', async () => {
    const home = open(memory());
    for (const next of [() => home.newest.answer(null), () => home.oldest.answer(null), () => home.whoami.answer(player), () => home.customs.answer([custom])]) {
      await next();
      await screen.findByRole('heading', { name: 'Reprends' });
      expect(cards()).toEqual([]);
      expect(seeAll() ?? 'Voir les').toBe('Voir les');
    }
    await home.catchUp();
    expect(cards()).toEqual([]);
    expect(seeAll()).toBe('Voir les');
    await home.games.answer([]);
    expect(cards().slice(0, 4)).toEqual(FINAL);
    expect(seeAll()).toBe('Voir les 4');
  });

  it('shows the list of the last visit from the first frame of the next one, which then only learns the names and the number', async () => {
    const kept = memory();
    const first = open(kept);
    await settle(first);
    await waitFor(() => expect(kept.kept?.customs).toEqual([custom]));
    first.unmount();

    const home = open(kept);
    await screen.findByRole('heading', { name: 'Cette semaine' });
    const before = shape();
    expect([before.resume, document.querySelectorAll('[data-resume] ul ~ a').length]).toEqual(['tall', 1]);
    const all = cards();
    expect(new Set(all)).toEqual(new Set([...FINAL, ...GAMES]));
    expect(JSON.stringify(kept.kept)).not.toMatch(/A2B3C4|Léa|Noël/);
    expect(screen.queryByText('Avec Léa')).toBeNull();
    for (const next of [() => home.newest.answer(null), () => home.whoami.answer(player), () => home.oldest.answer(null), () => home.customs.answer([custom]), () => home.fetchDaily.answer(today), () => home.catchUp()]) {
      await next();
      expect(shape()).toEqual(before);
      expect(cards()).toEqual(all);
      expect(seeAll()).toBe('Voir les');
    }
    await home.games.answer([withLea, game('b'), game('c')]);
    expect(shape()).toEqual(before);
    expect(cards()).toEqual(all);
    expect(screen.getByText('Avec Léa')).toBeInTheDocument();
    expect(seeAll()).toBe('Voir les 7');
  });

  it('drops a kept custom grid the account no longer has, and never shows it to somebody else', async () => {
    const kept = memory({ player: 'u-1', subscriber: true, dailies: DAYS.slice(0, 7), customs: [custom], games: { count: 0 } });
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

  describe('with the games of the last visit', () => {
    const since = Date.parse('2026-12-26T14:00:00Z');
    const of = (who: string, from = since): KeptHome => ({ ...KEPT, dailies: DAYS, customs: [], games: { count: 1, last: { player: who, since: from, list: [{ id: 'a' as LobbySummary['id'], state: 'IN_PROGRESS', playerCount: 2, lastActivityAt: '2026-12-27T10:00:00Z', progress: { solvedCells: 1, totalCells: 10 }, players: [{ self: true }, { self: false }] }] } } });
    const first = () => waitFor(() => expect(section('Cette semaine')).not.toBeNull());

    it.each([
      ['a player signed in last time', 'u-1', 'Mésange', since, true],
      ['a guest, their own', 's', null, since, true],
      ['a guest, those of an account', 'u-1', null, since, false],
      ['nobody known', 's', 'unknown', since, false],
      ['a player whose session has ended by now', 'u-1', 'Mésange', since - 7 * 86_400_000, false],
    ])('shows them to %s: %#', async (_who, owner, name, from, shown) => {
      open(memory(of(owner, from)), name);
      await first();
      expect(cards().includes('/lobby/a')).toBe(shown);
    });

    it.each([['somebody else', { ...player, userId: 'u-2' }], ['nobody', null]])('goes back to the placeholders when %s is signed in', async (_who, whoami) => {
      const home = open(memory(of('u-1')));
      await waitFor(() => expect(cards()).toContain('/lobby/a'));
      await home.whoami.answer(whoami);
      expect(cards()).toEqual([]);
      expect(section('Reprends')).toHaveAttribute('aria-busy', 'true');
      await home.games.answer([game('b')]);
      expect(cards()).toContain('/lobby/b');
      expect(cards()).not.toContain('/lobby/a');
    });

    it('keeps them while the server is away, and does not learn a guest’s list meanwhile', async () => {
      const kept = memory(of('u-1'));
      const home = open(kept);
      await home.whoami.fail();
      await home.games.answer([]);
      expect(cards()).toContain('/lobby/a');
      expect(seeAll()).toBe('Voir tout');
      expect(kept.kept).toMatchObject(of('u-1'));
    });

    it('says in its place that a game is gone, the way to the message still open', async () => {
      const home = open(memory(of('u-1')));
      await waitFor(() => expect(cards()[0]).toBe('/lobby/a'));
      await home.whoami.answer(player);
      await home.games.answer([]);
      expect(screen.getByRole('link', { name: 'Partie à 2 introuvable, finie ou quittée' })).toHaveAttribute('href', '/lobby/a');
      expect(cards()[0]).toBe('/lobby/a');
    });
  });

  describe('with a game of the last visit that has no host, pressed before anybody knows who is there', () => {
    const hostless = { ...game('a'), ownerless: true, playerCount: 2 } as LobbySummary;
    const press = async (owner: string, name: string | null) => {
      const last = { player: owner, since: Date.now(), list: [{ ...hostless, players: undefined }] };
      const home = open(memory({ ...KEPT, dailies: DAYS, games: { count: 1, last } }), name);
      const line = await screen.findByRole('button', { name: /sans hôte/ });
      act(() => line.click());
      expect(home.claimOwnership).not.toHaveBeenCalled();
      return home;
    };

    it('asks a guest to sign in, and the server nothing', async () => {
      const home = await press('s', null);
      await home.whoami.answer(null);
      expect(home.claimOwnership).not.toHaveBeenCalled();
      await home.games.answer([hostless]);
      expect(await screen.findByRole('dialog')).toBeInTheDocument();
      expect(home.claimOwnership).not.toHaveBeenCalled();
    });

    it('takes it over for an account once it is known to be still without a host', async () => {
      const home = await press('u-1', 'Mésange');
      await home.whoami.answer(player);
      expect(home.claimOwnership).not.toHaveBeenCalled();
      await home.games.answer([hostless]);
      expect(home.claimOwnership).toHaveBeenCalledExactlyOnceWith('a');
    });

    it('opens it when it is gone, for the page that says so', async () => {
      const home = await press('u-1', 'Mésange');
      await home.whoami.answer(player);
      await home.games.answer([]);
      await waitFor(() => expect(home.at()).toBe('/lobby/a'));
      expect(home.claimOwnership).not.toHaveBeenCalled();
    });

    it('does nothing when somebody else is there, and gives up after eight seconds without an answer', async () => {
      const home = await press('u-1', 'Mésange');
      await home.whoami.answer({ ...player, userId: 'u-2' });
      await home.games.answer([game('b')]);
      expect([home.at(), home.claimOwnership.mock.calls.length]).toEqual(['/', 0]);
      home.unmount();
      const late = await press('u-1', 'Mésange');
      act(() => void vi.advanceTimersByTime(5_000));
      await late.whoami.answer(player);
      act(() => void vi.advanceTimersByTime(3_100));
      await late.games.answer([hostless]);
      expect([late.at(), late.claimOwnership.mock.calls.length]).toEqual(['/', 0]);
    });
  });

  it('holds a place for the games on a first visit too, and says that they are out of reach', async () => {
    const home = open(memory());
    await home.whoami.answer(player);
    await home.newest.answer(null);
    await home.oldest.answer(null);
    await home.customs.answer([custom]);
    await home.catchUp();
    await home.games.fail();
    expect(within(section('Reprends')!).getAllByRole('listitem')[1]).toHaveTextContent(MESSAGE);
  });

  it('gives up on a source that never answers', async () => {
    const home = open(memory());
    await home.newest.answer(null);
    await home.oldest.answer(null);
    await waitFor(() => expect(seeAll()).toBe('Voir les'));
    act(() => void vi.advanceTimersByTime(8_000));
    expect(seeAll()).toBe('Voir tout');
    await home.whoami.answer(player);
    await home.games.answer([]);
    await home.customs.fail();
    await home.catchUp();
    expect(seeAll()).toBe('Voir les 3');
  });

  it('remembers how many games to wait for next time, those that are finished apart', async () => {
    const kept = memory({ ...KEPT, games: { count: 1 } });
    const home = open(kept);
    await home.whoami.answer(player);
    await home.games.answer([game('a'), game('b'), { ...game('c'), state: 'COMPLETED' } as LobbySummary]);
    expect(kept.kept?.games).toMatchObject({ count: 2, last: { player: 'u-1', list: [{ id: 'a' }, { id: 'b' }] } });
    expect(cards()).not.toContain('/lobby/c');
  });

  it('shows the grids at once when no game is expected, and puts those that come after them', async () => {
    const home = open(memory({ ...KEPT, dailies: DAYS, customs: [custom], games: { count: 0 } }));
    await waitFor(() => expect(cards().slice(0, 4)).toEqual(FINAL));
    const before = shape();
    await home.whoami.answer(player);
    await home.games.answer([game('a')]);
    expect(cards().slice(0, 4)).toEqual(FINAL);
    expect(cards().at(-1)).toBe('/lobby/a');
    expect(shape()).toEqual(before);
  });

  it('puts what nobody expected under the rest when there was nothing to go on with', async () => {
    const home = open(memory({ ...KEPT, dailies: DAYS.slice(0, 1), games: { count: 0 } }), 'Mésange', []);
    await screen.findByRole('heading', { name: 'Cette semaine' });
    const titles = () => [...document.querySelectorAll('h2')].map((title) => title.textContent);
    expect(titles()).not.toContain('Reprends');
    await home.whoami.answer(player);
    await home.games.answer([game('a')]);
    expect(document.querySelector('[data-resume]')).toBeNull();
    expect(titles()).toContain('Reprends');
  });

  it('shows the grids after three seconds and says, in the place held for them, that the games are out of reach', async () => {
    const home = open(memory({ ...KEPT, dailies: DAYS, games: { count: 2 } }));
    await home.whoami.answer(player);
    await act(() => vi.advanceTimersByTimeAsync(2_500));
    expect(cards()).toEqual([]);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    expect(cards().slice(0, 3)).toEqual(FINAL.slice(1));
    expect(within(section('Reprends')!).getByRole('status')).toHaveTextContent('Chargement des parties');
    await home.games.fail();
    const places = within(section('Reprends')!).getAllByRole('listitem');
    expect(places[1]).toHaveTextContent(MESSAGE);
    act(() => screen.getByRole('button', { name: 'Réessayer' }).click());
    expect(home.listMyLobbiesForUser).toHaveBeenCalledTimes(2);
  });

  it.each([[null, true, true], [502, true, false], [503, true, false], [504, true, false], [500, false, false], [401, false, false]])('after a failure with status %s, asks again quietly: %s (« Réessayer » focused: %s)', async (status, again, focused) => {
    const home = open(memory({ ...KEPT, games: { count: 1 } }));
    const away = () => Promise.reject(new LobbyClientError({ kind: 'upstream-unavailable', status, problem: null, message: 'away' }));
    home.listMyLobbiesForUser.mockImplementation(away);
    await home.whoami.answer(player);
    const message = () => screen.queryByText(MESSAGE);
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
    expect(cards()).toContain('/lobby/a');
    expect(document.activeElement).toBe(focused ? screen.getByRole('heading', { name: 'Reprends' }) : document.body);
  });

  it('sends the focus to the title of the list when there is no game after all', async () => {
    const home = open(memory({ ...KEPT, games: { count: 1 } }));
    await home.whoami.answer(player);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    screen.getByRole('button', { name: 'Réessayer' }).focus();
    await home.games.answer([]);
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(section('Reprends') ?? section('À rattraper')).toContainElement(document.activeElement as HTMLElement);
  });

  it('gives the placeholder another chance when the player asks again', async () => {
    const home = open(memory({ ...KEPT, games: { count: 1 } }));
    await home.whoami.answer(player);
    await act(() => vi.advanceTimersByTimeAsync(46_000));
    act(() => screen.getByRole('button', { name: 'Réessayer' }).click());
    expect(screen.queryByText(MESSAGE)).toBeNull();
    expect(within(section('Reprends')!).getByRole('status')).toHaveTextContent('Chargement des parties');
  });

  it('keeps the player’s home when the server cannot be reached', async () => {
    const home = open(memory({ player: 'u-1', subscriber: true, dailies: DAYS, customs: [custom], games: { count: 0 }, today: { iso: '2026-12-27', id: 'd-27', total: 4 } }));
    await home.newest.fail();
    await home.whoami.fail();
    await home.fetchDaily.fail();
    expect(cards().slice(0, 4)).toEqual(FINAL);
    expect(screen.getByRole('link', { name: 'Jouer la grille du jour' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ton espace, Mésange' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Garde tes grilles/ })).toBeNull();
  });

  it('shows a guest who only played shared games their games, from the first frame', async () => {
    const kept = memory();
    rememberSharedGame(kept);
    const home = open(kept, null, []);
    await screen.findByRole('heading', { name: 'Reprends' });
    expect(screen.queryByRole('link', { name: 'Comment on joue' })).toBeNull();
    const first = shape();
    await home.whoami.answer(null);
    expect(shape()).toEqual(first);
    await home.games.answer([game('a')]);
    await home.newest.answer(null);
    await home.oldest.answer(null);
    await home.catchUp();
    expect(shape()).toEqual(first);
    expect(cards()[0]).toBe('/lobby/a');
    expect(screen.getByRole('button', { name: /Garde tes grilles/ })).toBeInTheDocument();
  });

  it('keeps the player’s home for a guest whose games are all gone', async () => {
    const kept = memory();
    rememberSharedGame(kept);
    for (let visit = 0; visit < 2; visit += 1) {
      const home = open(kept, null, []);
      await screen.findByRole('heading', { name: 'Cette semaine' });
      const before = shape().resume;
      await home.whoami.answer(null);
      await home.games.answer([]);
      await home.newest.answer(null);
      await home.oldest.answer(null);
      await home.catchUp();
      expect(shape().resume).toBe(before);
      expect(section('À rattraper')).not.toBeNull();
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
