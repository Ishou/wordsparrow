import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import type { CustomPuzzles, CustomPuzzleSummary, DailySummariesPage, DailySummary, PuzzleRepository } from '@/application';
import type { AuthClient } from '@/application/auth';
import type { LobbyClient, LobbySummary } from '@/application/game';
import type { SoloEntriesStore, SoloLockedCell } from '@/application/solo/SoloEntriesStore';
import type { LobbyId, SessionId, Pseudonym } from '@/domain/game';
import { AuthProvider } from '@/ui/components/auth';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { TabsRoute as GrillesTabsRoute, Route as GrillesRoute, AFinirRoute as GrillesAFinirRoute, EnCoursRoute as GrillesEnCoursRoute, MultijoueurRoute as GrillesMultijoueurRoute } from '@/ui/routes/grilles';
import { longDateFr, monthOf } from '@/ui/v2/dailyCalendarModel';
import { fullDay, monthName } from '@/ui/grids/gridsText';
import { expectAxeClean } from '@/test/a11y';
import { clearKeptHome, localStorageHome } from '@/infrastructure/session/localStorageHome';
import { fakeProgressSync } from './fixtures/fakeProgressSync';

const TODAY = new Date().toISOString().slice(0, 10);

function daysAgo(n: number): string {
  const d = new Date(`${TODAY}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

function summary(date: string, id: string, totalLetterCells = 14): DailySummary {
  return { id, date, gridNumber: 100, difficulty: null, totalLetterCells };
}

// today = 8/14 locked (en cours); done = 10/10 (terminée); fresh = 0 (à jouer); old = 0 + >7j (paywall candidate).
const SUMMARIES: ReadonlyArray<DailySummary> = [
  summary(TODAY, 'today'),
  summary(daysAgo(1), 'done', 10),
  summary(daysAgo(2), 'fresh'),
  summary(daysAgo(10), 'old'),
];

const LOCKED: Record<string, number> = { today: 8, done: 10, fresh: 0, old: 0 };

function lockedCells(n: number): ReadonlyArray<SoloLockedCell> {
  return Array.from({ length: n }, (_, i) => ({ row: 0, column: i }));
}

const soloStore = {
  load: () => [],
  save: () => {},
  loadLockedCells: (id: string) => lockedCells(LOCKED[id] ?? 0),
  lockCell: () => {},
  loadHintsUsed: () => 0,
  recordHintUsed: () => {},
  loadElapsed: () => 0,
  saveElapsed: () => {},
  clearForPuzzle: () => {},
} as unknown as SoloEntriesStore;

function repoOf(...pages: Array<DailySummariesPage | Promise<DailySummariesPage>>): PuzzleRepository {
  let call = 0;
  return {
    fetchById: () => Promise.reject(new Error('unused')),
    fetchDaily: () => Promise.resolve(null),
    listDailySummaries: () => Promise.resolve(pages[Math.min(call++, pages.length - 1)]),
  };
}

function deferred<T>(): { promise: Promise<T>; resolve: (v: T) => void } {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

const LOBBY: LobbySummary = {
  id: 'AAAA1111BBBB2222CCCC3333' as LobbyId,
  code: 'A2B3C4',
  state: 'IN_PROGRESS',
  gridConfig: { width: 7, height: 7 },
  playerCount: 3,
  connectedCount: 2,
  lastActivityAt: '2026-06-28T12:00:00Z',
  progress: { solvedCells: 12, totalCells: 50 },
};

function authClientOf(capabilities: readonly string[] | null): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(
      capabilities == null ? null : { userId: 'u-1', displayName: 'Lapin 472', capabilities },
    ),
    signInUrl: () => 'https://auth.test/google',
  } as unknown as AuthClient;
}

interface HarnessOptions {
  readonly repo?: PuzzleRepository;
  readonly customPuzzles?: Partial<CustomPuzzles>;
  readonly capabilities?: readonly string[] | null;
  readonly lobbyClient?: LobbyClient;
  readonly withMultiplayer?: boolean;
  readonly initialEntry?: string;
  /** Who was signed in here last, when the server does not say who is there. */
  readonly unanswered?: string;
  readonly service?: import('@/application/progress').ProgressSyncService;
}

function renderGrilles(opts: HarnessOptions = {}) {
  const repo = opts.repo ?? repoOf({ items: SUMMARIES, hasMore: false });
  const authClient = authClientOf(opts.capabilities ?? null);
  if (opts.unanswered) vi.mocked(authClient.whoami).mockRejectedValue(new Error('offline'));
  const getSession = () => ({ sessionId: 'session-1' as SessionId, pseudonym: 'Renard 423' as Pseudonym });
  const withMultiplayer = opts.withMultiplayer ?? true;
  const lobbyClient =
    opts.lobbyClient
    ?? ({ listMyLobbies: () => Promise.resolve([]), listMyLobbiesForUser: () => Promise.resolve([]) } as unknown as LobbyClient);
  const play = createRoute({ getParentRoute: () => AppLayoutRoute, path: 'play', component: () => <div>play</div> });
  const lobby = createRoute({
    getParentRoute: () => AppLayoutRoute,
    path: 'lobby/$lobbyId',
    component: () => <div>lobby</div>,
  });
  const routeTree = RootRoute.addChildren([
    AppLayoutRoute.addChildren([
      GrillesTabsRoute.addChildren([GrillesRoute, GrillesEnCoursRoute, GrillesAFinirRoute, GrillesMultijoueurRoute]),
      play,
      lobby,
    ]),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [opts.initialEntry ?? '/grilles'] }),
    context: {
      authClient,
      getPseudonym: () => 'Renard 423',
      puzzleRepository: repo,
      customPuzzles: opts.customPuzzles as CustomPuzzles | undefined,
      puzzleSolver: { validate: vi.fn(), verify: vi.fn() },
      sessionClient: {
        eraseSession: () => Promise.resolve({ deleted: 0 }),
        getSessionId: () => 'session-1',
        clearLocalSession: () => {},
      },
      soloEntriesStore: soloStore,
      progressSyncService: opts.service,
      homeMemory: localStorageHome,
      ...(withMultiplayer ? { lobbyClient, getSession } : {}),
    },
  });
  return {
    router,
    lobbyClient,
    ...render(
      <AuthProvider authClient={authClient} getPseudonym={() => 'Renard 423'} signInMemory={{ load: () => opts.unanswered, remember: () => {} }}>
        <RouterProvider router={router as never} />
      </AuthProvider>,
    ),
  };
}

async function findTodayCell() {
  // today's fixture has 8/14 locked cells: started, with a 57 % ring.
  return screen.findByRole('link', { name: `${longDateFr(TODAY)} (aujourd’hui) — commencée — 57 %` });
}

// Click ◀ until the viewed month is the one containing `date` (cells outside the viewed month don't render).
async function gotoMonthOf(date: string) {
  const target = monthName(monthOf(date), TODAY);
  for (let i = 0; i < 4 && screen.queryByRole('heading', { name: target }) == null; i++) {
    fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }));
  }
  expect(screen.getByRole('heading', { name: target })).toBeTruthy();
}

const TODAY_ROW = `${fullDay(TODAY, TODAY)}, grille du jour, 57 %`;
const GAME = /^Partie à 3.*%/;

// The menu only accepts an item the pointer has reached.
async function chooseLeave() {
  fireEvent.click(await screen.findByRole('button', { name: 'Partie à 3 : inviter ou quitter' }));
  const item = await screen.findByRole('menuitem', { name: 'Quitter' });
  fireEvent.pointerDown(item);
  await waitFor(() => expect(item).toHaveAttribute('data-highlighted'));
  fireEvent.click(item);
}

describe('/grilles — calendar', () => {
  it('skeletons while summaries are in flight, then shows the calendar', async () => {
    const d = deferred<DailySummariesPage>();
    renderGrilles({ repo: repoOf(d.promise) });
    expect(await screen.findByLabelText('Chargement des grilles')).toBeTruthy();
    d.resolve({ items: SUMMARIES, hasMore: false });
    expect(await findTodayCell()).toBeTruthy();
    expect(screen.queryByLabelText('Chargement des grilles')).toBeNull();
  });

  it('labels day cells by status: terminée / en cours / à jouer', async () => {
    renderGrilles();
    await findTodayCell();
    await gotoMonthOf(daysAgo(1));
    expect(screen.getByRole('link', { name: `${longDateFr(daysAgo(1))} — terminée` })).toBeTruthy();
    await gotoMonthOf(daysAgo(2));
    expect(screen.getByRole('link', { name: `${longDateFr(daysAgo(2))} — à jouer` })).toBeTruthy();
  });

  it('navigates a past day to /play with its date, today without a param', async () => {
    const { router } = renderGrilles();
    await findTodayCell();
    await gotoMonthOf(daysAgo(2));
    fireEvent.click(screen.getByRole('link', { name: `${longDateFr(daysAgo(2))} — à jouer` }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/play'));
    expect(router.state.location.search).toEqual({ date: daysAgo(2) });
  });

  it('loads the grids of the month in view ahead of the tap, and keeps that month on the way back', async () => {
    const old = daysAgo(40);
    const repo = repoOf({ items: [summary(TODAY, 'today'), summary(old, 'old')], hasMore: false });
    const fetchDaily = vi.spyOn(repo, 'fetchDaily');
    const { router } = renderGrilles({ repo, capabilities: ['grilles:all'] });
    await findTodayCell();
    await gotoMonthOf(old);
    await waitFor(() => expect(fetchDaily).toHaveBeenCalledWith(old), { timeout: 3000 });
    await act(() => router.navigate({ to: '/grilles/a-finir' } as never));
    fireEvent.click(await screen.findByRole('link', { name: 'Retour' }));
    expect(await screen.findByRole('heading', { level: 2, name: monthName(monthOf(old), TODAY) })).toBeTruthy();
  });

  it('opens the abonnement sheet on a paywalled day for a subscribable player', async () => {
    const { router } = renderGrilles({ capabilities: ['billing:subscribe'] });
    await findTodayCell();
    const lockedName = `${longDateFr(daysAgo(10))} — réservée aux abonnés`;
    // the capability arrives async from whoami; the cell re-renders locked once it lands
    await waitFor(() => {
      if (screen.queryByRole('button', { name: lockedName }) == null) {
        const target = monthName(monthOf(daysAgo(10)), TODAY);
        if (screen.queryByRole('heading', { name: target }) == null) {
          fireEvent.click(screen.getByRole('button', { name: 'Mois précédent' }));
        }
        expect(screen.getByRole('button', { name: lockedName })).toBeTruthy();
      }
    });
    fireEvent.click(screen.getByRole('button', { name: lockedName }));
    expect(await screen.findByText('Une grille réservée aux abonnés')).toBeTruthy();
    expect(router.state.location.pathname).toBe('/grilles');
  });

  it('shows old days as paywalled to a guest and playable to a subscriber', async () => {
    const { unmount } = renderGrilles({ capabilities: null });
    await findTodayCell();
    await gotoMonthOf(daysAgo(10));
    expect(screen.getByRole('button', { name: `${longDateFr(daysAgo(10))} — réservée aux abonnés` })).toBeTruthy();
    unmount();

    renderGrilles({ capabilities: ['grilles:all'] });
    await findTodayCell();
    await gotoMonthOf(daysAgo(10));
    expect(await screen.findByRole('link', { name: `${longDateFr(daysAgo(10))} — à jouer` })).toBeTruthy();
  });

  it('pages the whole archive and clamps month navigation to it', async () => {
    const oldest = daysAgo(40);
    const repo = repoOf(
      { items: [...SUMMARIES], hasMore: true },
      { items: [summary(oldest, 'oldest')], hasMore: false },
    );
    renderGrilles({ repo, capabilities: ['grilles:all'] });
    await findTodayCell();
    expect(screen.getByRole('button', { name: 'Mois suivant' })).toBeDisabled();
    await gotoMonthOf(oldest);
    expect(screen.getByRole('button', { name: 'Mois précédent' })).toBeDisabled();
    expect(await screen.findByRole('link', { name: `${longDateFr(oldest)} — à jouer` })).toBeTruthy();
  });
});

describe('/grilles — loading cost', () => {
  it('moves between the pages without fetching the archive or the progress again', async () => {
    const repo = repoOf({ items: SUMMARIES, hasMore: false });
    const list = vi.spyOn(repo, 'listDailySummaries');
    const service = fakeProgressSync();
    const { router } = renderGrilles({ repo, service, capabilities: [] });
    await findTodayCell();
    await act(() => router.navigate({ to: '/grilles/a-finir' } as never));
    expect(await screen.findByRole('heading', { level: 1, name: 'À finir' })).toBeTruthy();
    fireEvent.click(screen.getByRole('link', { name: 'Retour' }));
    await findTodayCell();
    expect(router.state.location.pathname).toBe('/grilles');
    expect(list).toHaveBeenCalledTimes(1);
    expect(service.sync).not.toHaveBeenCalled();
  });

  it('shows the newest days while older pages are still loading', async () => {
    const older = deferred<DailySummariesPage>();
    renderGrilles({ repo: repoOf({ items: SUMMARIES, hasMore: true }, older.promise) });
    expect(await findTodayCell()).toBeTruthy();
    await act(async () => older.resolve({ items: [summary(daysAgo(40), 'oldest')], hasMore: false }));
    await gotoMonthOf(daysAgo(40));
  });

  it('keeps the skeleton on À finir until the whole archive has been searched', async () => {
    const older = deferred<DailySummariesPage>();
    renderGrilles({
      repo: repoOf({ items: [summary(daysAgo(2), 'fresh')], hasMore: true }, older.promise),
      initialEntry: '/grilles/a-finir',
    });
    expect(await screen.findByText('Chargement des grilles')).toBeTruthy();
    expect(screen.queryByText('Aucune grille en cours')).toBeNull();
    await act(async () => older.resolve({ items: [], hasMore: false }));
    expect(await screen.findByText('Aucune grille en cours')).toBeTruthy();
  });

  it('shows the last known calendar at once when coming back', async () => {
    const pages = [{ items: SUMMARIES, hasMore: false }, deferred<DailySummariesPage>().promise];
    const repo = repoOf(...pages);
    const first = renderGrilles({ repo });
    await findTodayCell();
    first.unmount();
    renderGrilles({ repo });
    expect(await findTodayCell()).toBeTruthy();
  });

  it('asks for the games only once their page is opened', async () => {
    const listMyLobbies = vi.fn().mockResolvedValue([LOBBY]);
    const { router } = renderGrilles({ lobbyClient: { listMyLobbies } as unknown as LobbyClient });
    await findTodayCell();
    expect(listMyLobbies).not.toHaveBeenCalled();
    await act(() => router.navigate({ to: '/grilles/multijoueur' } as never));
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
  });
});

describe('/grilles — long-lived screen', () => {
  afterEach(() => vi.useRealTimers());

  it('asks for the games when their page is reached by an old link', async () => {
    const listMyLobbies = vi.fn().mockResolvedValue([LOBBY]);
    const { router } = renderGrilles({ lobbyClient: { listMyLobbies } as unknown as LobbyClient });
    await findTodayCell();
    expect(listMyLobbies).not.toHaveBeenCalled();
    await act(async () => {
      await router.navigate({ to: '/grilles', search: { onglet: 'plusieurs' } } as never);
    });
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
    expect(listMyLobbies).toHaveBeenCalledTimes(1);
  });

  it('asks for the new day when the player returns after midnight', async () => {
    const repo = repoOf({ items: SUMMARIES, hasMore: false });
    const list = vi.spyOn(repo, 'listDailySummaries');
    renderGrilles({ repo });
    await findTodayCell();
    // A month and a day ahead, so the displayed month has to follow too.
    const later = new Date(Date.now() + 32 * 86_400_000);
    vi.useFakeTimers({ toFake: ['Date'], now: later });
    fireEvent(document, new Event('visibilitychange'));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    expect(JSON.stringify(list.mock.calls[1])).toContain(later.toISOString().slice(0, 10));
    const nextName = new Intl.DateTimeFormat('fr-FR', { month: 'long', timeZone: 'UTC' }).format(later);
    expect(await screen.findByRole('heading', { level: 2, name: new RegExp(nextName, 'i') })).toBeTruthy();
  });
});

describe('/grilles — à finir', () => {
  it('leaves the lists to the home', async () => {
    renderGrilles();
    await findTodayCell();
    expect(screen.getByRole('heading', { level: 1, name: 'Calendrier' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'À finir' })).toBeNull();
    expect(screen.queryByText('Tes parties')).toBeNull();
  });

  it('legacy ?onglet=a-finir deep links redirect to the page', async () => {
    const { router } = renderGrilles({ initialEntry: '/grilles?onglet=a-finir' });
    expect(await screen.findByRole('link', { name: TODAY_ROW })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/grilles/a-finir');
    expect(router.state.location.search).toEqual({});
  });

  it('says so when the full list is empty', async () => {
    const repo = repoOf({ items: [summary(daysAgo(2), 'fresh')], hasMore: false });
    renderGrilles({ repo, initialEntry: '/grilles/a-finir' });
    expect(await screen.findByText('Aucune grille en cours')).toBeTruthy();
  });

  it('says so when the archive cannot be loaded', async () => {
    renderGrilles({ repo: repoOf({ items: [], hasMore: false }) });
    expect(await screen.findByText(/Les grilles ne s’affichent pas/)).toBeTruthy();
  });

  it('shows no multiplayer game when the adapters are absent', async () => {
    renderGrilles({ withMultiplayer: false, initialEntry: '/grilles/multijoueur' });
    await findTodayCell();
    expect(screen.queryByText('Tes parties')).toBeNull();
  });
});

describe('/grilles — the games among the grids', () => {
  it('shows grids and games in one list, last played first, and finished games under it', async () => {
    const at = (days: number, over: object) => ({ ...LOBBY, lastActivityAt: `${daysAgo(days)}T12:00:00Z`, ...over });
    const games = [at(30, { id: 'old', title: 'Vieille partie' }), at(0, { id: 'new', title: 'Partie de midi' }), at(1, { id: 'done', title: 'Partie finie', state: 'COMPLETED' })];
    const { container } = renderGrilles({ lobbyClient: { listMyLobbies: () => Promise.resolve(games) } as unknown as LobbyClient, initialEntry: '/grilles/en-cours' });
    const under = (await screen.findByRole('heading', { level: 2, name: 'Finies' })).closest('section')!;
    const hrefs = (root: ParentNode) => [...root.querySelectorAll('li > a, li > div > a')].map((a) => a.getAttribute('href'));
    expect(hrefs(container)).toEqual(['/lobby/new', '/play', '/lobby/old', '/lobby/done']);
    expect(hrefs(under)).toEqual(['/lobby/done']);
    await expectAxeClean(container);
  });

  it('shows the grids and says it when the games cannot be loaded', async () => {
    const listMyLobbies = vi.fn().mockRejectedValue(new Error('down'));
    renderGrilles({ lobbyClient: { listMyLobbies } as unknown as LobbyClient, initialEntry: '/grilles/en-cours' });
    expect(await screen.findByText('Impossible de charger tes parties.')).toBeTruthy();
    expect(screen.getByRole('link', { name: `${fullDay(TODAY, TODAY)} 57 %` })).toBeTruthy();
    screen.getByRole('button', { name: 'Réessayer' }).focus();
    listMyLobbies.mockResolvedValue([LOBBY]);
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1 })).toHaveFocus();
  });
});

describe('/grilles — à plusieurs', () => {
  it('lists the games on their page', async () => {
    const lobbyClient = { listMyLobbies: () => Promise.resolve([LOBBY]) } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, initialEntry: '/grilles/multijoueur' });
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
  });

  it('tells the home that a guest has shared games', async () => {
    const lobbyClient = { listMyLobbies: () => Promise.resolve([LOBBY]) } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, initialEntry: '/grilles/multijoueur' });
    await screen.findByRole('link', { name: GAME });
    expect(localStorageHome.load()?.playedTogether).toBe(true);
    clearKeptHome();
  });

  it('uses the user-scoped list when authed and skips the session-scoped one (ADR-0066)', async () => {
    const listMyLobbies = vi.fn().mockResolvedValue([]);
    const listMyLobbiesForUser = vi.fn().mockResolvedValue([LOBBY]);
    const lobbyClient = { listMyLobbies, listMyLobbiesForUser } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
    expect(listMyLobbiesForUser).toHaveBeenCalled();
    expect(listMyLobbies).not.toHaveBeenCalled();
  });

  it('creates a lobby and navigates to it', async () => {
    const createLobby = vi.fn().mockResolvedValue({ id: 'AAAA1111BBBB2222CCCC3333' });
    const lobbyClient = {
      listMyLobbiesForUser: () => Promise.resolve([]),
      createLobby,
    } as unknown as LobbyClient;
    const { router } = renderGrilles({ lobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    const create = await screen.findByRole('button', { name: 'Nouvelle partie' });
    expect(create).not.toHaveAccessibleDescription();
    fireEvent.click(create);
    await waitFor(() => expect(router.state.location.pathname).toBe('/lobby/AAAA1111BBBB2222CCCC3333'));
    expect(createLobby).toHaveBeenCalledWith({ ownerSessionId: 'session-1', ownerPseudonym: 'Renard 423' });
  });

  it('asks a guest to sign in before creating a game (ADR-0083)', async () => {
    const createLobby = vi.fn();
    renderGrilles({ lobbyClient: { listMyLobbies: () => Promise.resolve([]), createLobby } as unknown as LobbyClient, initialEntry: '/grilles/multijoueur' });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Nouvelle partie' })).toHaveAccessibleDescription('Compte gratuit'));
    fireEvent.click(screen.getByRole('button', { name: 'Nouvelle partie' }));
    expect(await screen.findByText('Connecte-toi pour créer une partie')).toBeTruthy();
    expect(createLobby).not.toHaveBeenCalled();
  });

  it('does not tell a player of this device that they need an account while nobody says who is there', async () => {
    const listMyLobbies = vi.fn().mockResolvedValue([]);
    renderGrilles({ lobbyClient: { listMyLobbies } as unknown as LobbyClient, unanswered: 'Lapin 472', initialEntry: '/grilles/multijoueur' });
    await waitFor(() => expect(listMyLobbies).toHaveBeenCalled());
    expect(await screen.findByRole('button', { name: 'Nouvelle partie' })).not.toHaveAccessibleDescription();
  });

  it('leads to the join page', async () => {
    renderGrilles({ initialEntry: '/grilles/multijoueur' });
    expect(await screen.findByRole('link', { name: 'Rejoindre' })).toHaveAttribute('href', '/join');
  });

  it('an authed player claiming an ownerless row claims ownership and navigates on success (ADR-0098 §6)', async () => {
    const claimOwnership = vi.fn().mockResolvedValue(undefined);
    const lobbyClient = {
      listMyLobbies: () => Promise.resolve([]),
      listMyLobbiesForUser: () => Promise.resolve([{ ...LOBBY, ownerless: true }]),
      claimOwnership,
    } as unknown as LobbyClient;
    const { router } = renderGrilles({ lobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    fireEvent.click(await screen.findByRole('button', { name: GAME }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${LOBBY.id}`));
    expect(claimOwnership).toHaveBeenCalledWith(LOBBY.id);
  });

  it('surfaces a toast when an authed claim on an ownerless row fails', async () => {
    const claimOwnership = vi.fn().mockRejectedValue(new Error('conflict'));
    const lobbyClient = {
      listMyLobbies: () => Promise.resolve([]),
      listMyLobbiesForUser: () => Promise.resolve([{ ...LOBBY, ownerless: true }]),
      claimOwnership,
    } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    fireEvent.click(await screen.findByRole('button', { name: GAME }));
    expect(await screen.findByText('Impossible de reprendre la partie.')).toBeTruthy();
  });

  it('a guest leaving a game confirms, calls leaveLobby and refetches the list so the row drops (ADR-0098 §6)', async () => {
    const leaveLobby = vi.fn().mockResolvedValue(undefined);
    const listMyLobbies = vi
      .fn()
      .mockResolvedValueOnce([LOBBY]) // initial load
      .mockResolvedValue([]); // after leaving, the row is gone
    const lobbyClient = { listMyLobbies, leaveLobby } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, initialEntry: '/grilles/multijoueur' });
    await chooseLeave();
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
    await waitFor(() => expect(leaveLobby).toHaveBeenCalledWith(LOBBY.id, listMyLobbies.mock.calls[0]![0]));
    await waitFor(() =>
      expect(screen.queryByRole('link', { name: GAME })).toBeNull(),
    );
    expect(localStorageHome.load()?.games?.rows).toEqual([]);
    expect(listMyLobbies).toHaveBeenCalledTimes(2);
  });

  it('leaves by the account of a signed-in player, not by the session', async () => {
    const leaveLobby = vi.fn().mockResolvedValue(undefined);
    renderGrilles({ lobbyClient: { listMyLobbiesForUser: () => Promise.resolve([LOBBY]), leaveLobby } as unknown as LobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    await chooseLeave();
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
    await waitFor(() => expect(leaveLobby).toHaveBeenCalledExactlyOnceWith(LOBBY.id, undefined));
  });

  it.each([
    ['still lists it', () => Promise.resolve([LOBBY])],
    ['cannot be read', () => Promise.reject(new Error('down'))],
  ])('surfaces a toast when leaving a game fails and the list %s, and keeps the game', async (_what, again) => {
    const leaveLobby = vi.fn().mockRejectedValue(new Error('boom'));
    const lobbyClient = {
      listMyLobbiesForUser: vi.fn().mockImplementation(again).mockResolvedValueOnce([LOBBY]),
      leaveLobby,
    } as unknown as LobbyClient;
    renderGrilles({ lobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    await chooseLeave();
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
    expect(await screen.findByText('Impossible de quitter la partie. Réessaie.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
  });

  it('says within 3 s that leaving failed when the list does not answer', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([LOBBY]).mockReturnValue(new Promise(() => {}));
    const leaveLobby = vi.fn().mockRejectedValue(new Error('cut'));
    renderGrilles({ lobbyClient: { listMyLobbiesForUser, leaveLobby } as unknown as LobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    await chooseLeave();
    const leave = await screen.findByRole('button', { name: 'Quitter' });
    vi.useFakeTimers();
    try {
      fireEvent.click(leave);
      await act(async () => { await vi.advanceTimersByTimeAsync(2_900); });
      expect(leave).toHaveAttribute('aria-disabled', 'true');
      await act(async () => { await vi.advanceTimersByTimeAsync(200); });
      expect(screen.getByText('Impossible de quitter la partie. Réessaie.')).toBeTruthy();
      expect(leave).not.toHaveAttribute('aria-disabled');
    } finally { vi.useRealTimers(); }
  });

  it('stays focusable while it creates, and reads the games again once the sheet closes on a lost answer', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([LOBBY]).mockResolvedValue([]);
    let answer: (owned: unknown) => void = () => {};
    const createLobby = vi.fn(() => new Promise((resolve) => { answer = resolve; }));
    const relinquishOwnership = vi.fn().mockRejectedValue(new Error('too long'));
    renderGrilles({ lobbyClient: { listMyLobbiesForUser, createLobby, relinquishOwnership } as unknown as LobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    await screen.findByRole('link', { name: GAME });
    const add = screen.getByRole('button', { name: /Nouvelle partie/ });
    fireEvent.click(add);
    expect(add).toBeEnabled();
    expect(add).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(add);
    expect(createLobby).toHaveBeenCalledOnce();
    await act(async () => answer({ ...LOBBY, ownerSessionId: 's-1', players: [], game: null }));
    fireEvent.click(await screen.findByRole('button', { name: /en créer une autre/ }));
    await screen.findByRole('alert');
    expect(listMyLobbiesForUser).toHaveBeenCalledOnce();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('link', { name: GAME, hidden: true })).toBeNull());
  });

  it('lists a game created all the same, its answer lost', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([]).mockResolvedValue([LOBBY]);
    const createLobby = vi.fn().mockRejectedValue(new Error('too long'));
    renderGrilles({ lobbyClient: { listMyLobbiesForUser, createLobby } as unknown as LobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    const add = await screen.findByRole('button', { name: /Nouvelle partie/ });
    await waitFor(() => expect(listMyLobbiesForUser).toHaveBeenCalledOnce());
    fireEvent.click(add);
    expect(await screen.findByText('Impossible de créer la partie. Réessaie.')).toBeTruthy();
    expect(await screen.findByRole('link', { name: GAME })).toBeTruthy();
  });

  it('no longer lists a game that was left although the answer was lost', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([LOBBY]).mockResolvedValue([]);
    const leaveLobby = vi.fn().mockRejectedValue(new Error('cut'));
    renderGrilles({ lobbyClient: { listMyLobbiesForUser, leaveLobby } as unknown as LobbyClient, capabilities: [], initialEntry: '/grilles/multijoueur' });
    await chooseLeave();
    fireEvent.click(await screen.findByRole('button', { name: 'Quitter' }));
    await waitFor(() => expect(leaveLobby).toHaveBeenCalled());
    await waitFor(() => expect(screen.queryByRole('link', { name: GAME, hidden: true })).toBeNull());
    await waitFor(() => expect(screen.queryByRole('alertdialog')).toBeNull());
    expect(screen.queryByText('Impossible de quitter la partie. Réessaie.')).toBeNull();
    await waitFor(() => expect(document.getElementById('main-content')).toHaveFocus());
  });

  it('a guest (anon) tapping an ownerless row is prompted to sign in and never claims (ADR-0083)', async () => {
    const claimOwnership = vi.fn().mockResolvedValue(undefined);
    const lobbyClient = {
      listMyLobbies: () => Promise.resolve([{ ...LOBBY, ownerless: true }]),
      claimOwnership,
    } as unknown as LobbyClient;
    // capabilities:null ⇒ whoami resolves null ⇒ AuthProvider settles 'anon'.
    renderGrilles({ lobbyClient, capabilities: null, initialEntry: '/grilles/multijoueur' });
    fireEvent.click(await screen.findByRole('button', { name: GAME }));
    expect(await screen.findByText('Connecte-toi pour reprendre la partie')).toBeTruthy();
    expect(claimOwnership).not.toHaveBeenCalled();
  });
});

describe('/grilles — a11y', () => {
  it('is axe-clean once loaded (ADR-0050)', async () => {
    const { container } = renderGrilles();
    await findTodayCell();
    await expectAxeClean(container);
  });
});

describe('/grilles — cross-device progress sync', () => {
  it('re-derives the "à finir" list when a merge notifies', async () => {
    const service = fakeProgressSync();
    renderGrilles({ capabilities: [], service, initialEntry: '/grilles/a-finir' });
    await screen.findByRole('link', { name: TODAY_ROW });

    try {
      act(() => {
        LOCKED.today = 14; // full → status flips from 'progress' to 'done'
        service.announce();
      });

      await waitFor(() =>
        expect(screen.queryByRole('link', { name: TODAY_ROW })).toBeNull(),
      );
    } finally {
      LOCKED.today = 8; // restore shared fixture for other tests
    }
  });
});

describe('/grilles — custom grids to finish (ADR-0128)', () => {
  const custom = (id: string, totalLetterCells: number): CustomPuzzleSummary => ({
    id, width: 9, height: 7, confirmWords: true, totalLetterCells, createdAt: '2026-06-01T08:00:00Z',
  });
  const NAME = /^9 × 7, sur mesure du 1er juin/;

  it('lists the unfinished ones, even once the subscription has ended', async () => {
    const list = async () => [custom('fresh', 30), custom('today', 40), custom('done', 10)];
    const { router } = renderGrilles({ capabilities: [], customPuzzles: { list }, initialEntry: '/grilles/a-finir' });
    const rows = await screen.findAllByRole('link', { name: NAME });
    // `done` has its 10 cells locked; a grid nothing was typed in yet still counts as started.
    expect(rows).toHaveLength(2);
    expect(rows[1]).toHaveTextContent('20 %');
    fireEvent.click(rows[0]);
    await waitFor(() => expect(router.state.location.search).toEqual({ grille: 'fresh' }));
  });

  it('shows the grids to finish all at once, so that none moves under the finger', async () => {
    const answer = deferred<ReadonlyArray<CustomPuzzleSummary>>();
    const service = fakeProgressSync();
    service.hasCaughtUp.mockReturnValue(false);
    const list = vi.fn(() => answer.promise);
    renderGrilles({ capabilities: [], customPuzzles: { list }, service, initialEntry: '/grilles/a-finir' });
    await waitFor(() => expect(list).toHaveBeenCalled());
    await act(async () => {});
    expect(screen.queryByRole('link', { name: TODAY_ROW })).toBeNull();
    await act(async () => answer.resolve([]));
    expect(screen.getByText('Chargement des grilles')).toBeInTheDocument();
    act(() => {
      service.hasCaughtUp.mockReturnValue(true);
      service.announce();
    });
    expect(await screen.findByRole('link', { name: TODAY_ROW })).toBeInTheDocument();
  });

  it('shows what is known when a source never answers', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const list = vi.fn(() => new Promise<never>(() => {}));
      renderGrilles({ capabilities: [], customPuzzles: { list }, initialEntry: '/grilles/a-finir' });
      await waitFor(() => expect(list).toHaveBeenCalled());
      act(() => void vi.advanceTimersByTime(8_000));
      expect(await screen.findByRole('link', { name: TODAY_ROW })).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it('still shows the dailies when the custom list is out of reach', async () => {
    renderGrilles({ capabilities: [], customPuzzles: { list: () => Promise.reject(new Error('offline')) }, initialEntry: '/grilles/a-finir' });
    expect(await screen.findByRole('link', { name: TODAY_ROW })).toBeTruthy();
    expect(screen.queryByRole('link', { name: NAME })).toBeNull();
  });

  it('asks nothing for a signed-out player', async () => {
    const list = vi.fn();
    renderGrilles({ customPuzzles: { list }, initialEntry: '/grilles/a-finir' });
    await screen.findByRole('link', { name: TODAY_ROW });
    expect(list).not.toHaveBeenCalled();
  });
});
