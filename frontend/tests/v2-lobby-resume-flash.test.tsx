import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRoute, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import {
  type ConnectionState,
  type GameClient,
  type GameEvent,
  type LobbyClient,
  LobbyClientError,
} from '@/application/game';
import type { HomeMemory } from '@/application/session/HomeMemory';
import { localStorageHome } from '@/infrastructure/session/localStorageHome';
import { keepGames, lastGames } from '@/ui/grids/lastGames';
import type { LobbySummary } from '@/application/game';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { AuthClient } from '@/application/auth/AuthClient';
import { AuthProvider } from '@/ui/components/auth';
import type { Lobby, LobbyId, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { Route as LobbyRoute, lobbyLoaderRetryPolicy } from '@/ui/routes/lobby.$lobbyId';

const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const pseudonym = 'Joueur 1234' as Pseudonym;
const lobbyId = '7gQ2xK9p' as LobbyId;

const waitingLobby: Lobby & { readonly id: LobbyId } = {
  id: lobbyId,
  ownerSessionId: sessionId,
  players: [{ playerId: sessionId as unknown as PlayerId, sessionId, pseudonym, joinedAt: '2026-06-27T15:30:00Z' }],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
};

const gamePuzzle = {
  id: 'p1',
  title: 'Test',
  language: 'fr',
  width: 1,
  height: 1,
  hintsAllowed: 0,
  cells: [{ kind: 'letter', position: { row: 0, column: 0 }, letter: null }],
  clues: [],
  createdAt: '2026-06-27T15:31:00Z',
};

const inProgressLobby: Lobby & { readonly id: LobbyId } = {
  ...waitingLobby,
  state: 'IN_PROGRESS',
  game: {
    puzzle: gamePuzzle,
    entries: [],
    lockedPositions: [],
    startedAt: '2026-06-27T15:31:00Z',
    completedAt: null,
  } as unknown as Lobby['game'],
};

const ownerlessInProgressLobby: Lobby & { readonly id: LobbyId } = {
  ...inProgressLobby,
  ownerless: true,
};

const stubPuzzleSolver: PuzzleSolver = {
  validate: () => Promise.resolve({ solved: false }),
  verify: () => Promise.reject(new Error('not used')),
};
const emptyStore: SoloEntriesStore = {
  load: () => [],
  save: () => {},
  loadLockedCells: () => [],
  lockCell: () => {},
  loadHintsUsed: () => 0,
  recordHintUsed: () => {},
  loadElapsed: () => 0,
  saveElapsed: () => {},
  clearForPuzzle: () => {},
};
const stubAuthClient: AuthClient = {
  whoami: () => Promise.resolve(null),
  getMe: vi.fn(),
  updateMe: vi.fn(),
  deleteMe: vi.fn(),
  logout: vi.fn(),
  logoutAll: vi.fn(),
  startEmailOtp: vi.fn(),
  verifyEmailOtp: vi.fn(),
  signInUrl: (provider, returnTo) => `https://auth.test/${provider}?return=${returnTo}`,
};

const subscribers = new Set<(e: GameEvent) => void>();
const dropped = new Set<() => void>();
function makeStubGameClient(): GameClient {
  return {
    connect: () => Promise.resolve(),
    joinLobby: () => {},
    renameSelf: () => {},
    setGridConfig: () => {},
    setMode: () => {},
    startGame: () => {},
    cellUpdate: () => {},
    cellFocus: () => {},
    leaveLobby: () => {},
    rotateCode: () => {},
    removePlayer: () => {},
    rematch: () => {},
    returnToSalon: () => {},
    giveUp: () => {},
    disconnect: () => {},
    subscribe: (h) => { subscribers.add(h); return () => { subscribers.delete(h); }; },
    subscribeDrops: (h) => { dropped.add(h); return () => { dropped.delete(h); }; },
    subscribeConnectionState: (h: (s: ConnectionState) => void) => {
      h('connected');
      return () => {};
    },
  };
}

// A `/` home route sits alongside the lobby so the test can navigate away and back —
// reproducing the resume flow (Accueil → « Reprendre ma partie » → /lobby/$id).
function makeRouter(getLobby: LobbyClient['getLobby'], authClient: AuthClient = stubAuthClient, homeMemory?: HomeMemory) {
  const lobbyClient: LobbyClient = {
    createLobby: vi.fn().mockResolvedValue(waitingLobby),
    getLobby,
    claimOwnership: vi.fn().mockResolvedValue(waitingLobby),
    relinquishOwnership: vi.fn().mockResolvedValue(waitingLobby),
    leaveLobby: vi.fn().mockResolvedValue(undefined),
    findByCode: vi.fn().mockResolvedValue(waitingLobby),
    listMyLobbies: vi.fn().mockResolvedValue([]),
    listMyLobbiesForUser: vi.fn().mockResolvedValue([]),
    rebindLobbySessions: vi.fn().mockResolvedValue(undefined),
    unbindLobbySessions: vi.fn().mockResolvedValue(undefined),
  };
  const puzzleRepository: PuzzleRepository = {
    fetchById: () => Promise.resolve(null as never),
    fetchDaily: () => Promise.resolve(null),
    listDailySummaries: () => Promise.resolve({ items: [], hasMore: false }),
  };
  const homeRoute = createRoute({
    getParentRoute: () => AppLayoutRoute,
    path: '/',
    component: () => <div>accueil</div>,
  });
  const routeTree = RootRoute.addChildren([
    AppLayoutRoute.addChildren([homeRoute, LobbyRoute]),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: {
      authClient,
      puzzleRepository,
      puzzleSolver: stubPuzzleSolver,
      sessionClient: {
        eraseSession: () => Promise.resolve({ deleted: 0 }),
        getSessionId: () => 'test-session-id',
        clearLocalSession: () => {},
      },
      soloEntriesStore: emptyStore,
      homeMemory,
      lobbyClient,
      gameClient: makeStubGameClient(),
      getSession: () => ({ sessionId, pseudonym }),
      setPseudonym: () => {},
      lobbyJoinCodeStash: { stash: () => {}, read: () => null, clear: () => {} },
    },
  });
  return { router, lobbyClient };
}

function renderRouter(
  router: ReturnType<typeof makeRouter>['router'],
  authClient: AuthClient = stubAuthClient,
) {
  return render(
    <AuthProvider authClient={authClient} getPseudonym={() => pseudonym}>
      <RouterProvider router={router} />
    </AuthProvider>,
  );
}

const goLobby = (router: ReturnType<typeof makeRouter>['router']) =>
  router.navigate({ to: '/lobby/$lobbyId', params: { lobbyId } });

// Salon-unique lead copy — distinguishes the waiting room from LiveCoopScreen (which also carries a « Quitter » control).
const SALON_MARKER = 'Partie à plusieurs';

beforeEach(() => {
  lobbyLoaderRetryPolicy.reset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('v2 /lobby/$lobbyId — resuming an in-progress game shows no waiting-room flash', () => {
  it('never paints SalonScreen when a stale WAITING snapshot was cached, then the lobby is now IN_PROGRESS', async () => {
    let deferred: { resolve: (l: Lobby) => void } | null = null;
    let phase: 'waiting' | 'in-progress' = 'waiting';
    const getLobby = vi.fn<LobbyClient['getLobby']>().mockImplementation(() => {
      if (phase === 'waiting') return Promise.resolve(waitingLobby);
      return new Promise<Lobby>((resolve) => { deferred = { resolve }; });
    });
    const { router } = makeRouter(getLobby);
    renderRouter(router);

    // First visit: WAITING → the salon renders and its snapshot lands in the loader cache.
    await act(async () => { await goLobby(router); });
    expect(await screen.findByText(SALON_MARKER)).toBeTruthy();

    // Leave to Accueil; the WAITING match stays in the router cache (default gcTime).
    await act(async () => { await router.navigate({ to: '/' }); });
    await screen.findByText('accueil');

    // The owner has since started the game: the server now answers IN_PROGRESS (deferred).
    phase = 'in-progress';

    // Resume: navigate back to the same lobby while the loader is in flight —
    // the router must show the pending placeholder, NEVER the stale waiting room.
    let navPromise!: Promise<void>;
    await act(async () => {
      navPromise = goLobby(router) as unknown as Promise<void>;
      await Promise.resolve();
    });
    expect(screen.queryByText(SALON_MARKER)).toBeNull();

    // Resolve the in-flight loader → the live grid mounts, with no salon frame in between.
    await act(async () => {
      deferred!.resolve(inProgressLobby);
      await navPromise;
    });
    expect(await screen.findByRole('button', { name: 'Options de la grille' })).toBeTruthy();
    expect(screen.queryByText(SALON_MARKER)).toBeNull();
  });

  it('gives the host’s buttons to an account whose seat is on another device', async () => {
    const seat = { ...waitingLobby.players[0]!, playerId: 'u-1' as PlayerId, sessionId: 's-tablet' as SessionId };
    const authClient: AuthClient = { ...stubAuthClient, whoami: () => Promise.resolve({ userId: 'u-1', displayName: 'Lapin 472', capabilities: [] }) };
    const { router } = makeRouter(async () => ({ ...waitingLobby, ownerSessionId: seat.sessionId, players: [seat] }), authClient);
    renderRouter(router, authClient);
    await act(async () => { await goLobby(router); });
    expect(await screen.findByRole('button', { name: 'Lancer la partie' })).toBeTruthy();
  });

  it('still renders the waiting room for a genuinely WAITING lobby (no regression)', async () => {
    const getLobby = vi.fn<LobbyClient['getLobby']>().mockResolvedValue(waitingLobby);
    const { router } = makeRouter(getLobby);
    renderRouter(router);
    await act(async () => { await goLobby(router); });
    await waitFor(() => expect(screen.getByText(SALON_MARKER)).toBeTruthy());
    expect(screen.queryByRole('button', { name: 'Options de la grille' })).toBeNull();
  });
});

describe('v2 /lobby/$lobbyId — claiming an ownerless game (ADR-0098 §6 / ADR-0083)', () => {
  // A controllable whoami: the test resolves it only after the claim button is up, so the
  // auth state settles deterministically to anon/authed before the tap (no loading-window race).
  const goOwnerless = async (whoamiResult: Awaited<ReturnType<AuthClient['whoami']>>) => {
    let resolveWhoami!: (v: Awaited<ReturnType<AuthClient['whoami']>>) => void;
    const authClient: AuthClient = {
      ...stubAuthClient,
      whoami: () => new Promise((resolve) => { resolveWhoami = resolve; }),
    };
    const getLobby = vi.fn<LobbyClient['getLobby']>().mockResolvedValue(ownerlessInProgressLobby);
    const { router, lobbyClient } = makeRouter(getLobby, authClient);
    renderRouter(router, authClient);
    await act(async () => { await goLobby(router); });
    await screen.findByRole('button', { name: 'Reprendre la partie' });
    await act(async () => { resolveWhoami(whoamiResult); await Promise.resolve(); });
    return { lobbyClient };
  };

  it('prompts a guest (anon) to sign in and never calls claimOwnership; the game stays playable', async () => {
    const { lobbyClient } = await goOwnerless(null);
    // Playing is never gated for a guest — the on-screen keyboard is present before any claim tap
    // (asserted here, not after: the sign-in modal makes the background inert once open).
    expect(screen.getByRole('button', { name: 'Effacer' })).toBeTruthy();
    act(() => {
      screen.getByRole('button', { name: 'Reprendre la partie' }).click();
    });
    expect(await screen.findByText('Connecte-toi pour reprendre la partie')).toBeTruthy();
    expect(lobbyClient.claimOwnership).not.toHaveBeenCalled();
  });

  it.each([
    ['active-game-quota-exceeded', 'Tu as déjà une partie en cours. Quitte-la pour reprendre celle-ci.'],
    ['lobby-claim-forbidden', 'Impossible de reprendre la partie.'],
  ])('asks once at a time, keeps the focus and says why it was refused: %s', async (type, words) => {
    const { lobbyClient } = await goOwnerless({ userId: 'u-1', displayName: 'Lapin 472', capabilities: [] });
    let refuse!: (error: Error) => void;
    vi.mocked(lobbyClient.claimOwnership).mockReturnValue(new Promise((_, reject) => { refuse = reject; }));
    const claim = screen.getByRole('button', { name: 'Reprendre la partie' });
    act(() => { claim.focus(); claim.click(); });
    act(() => claim.click());
    expect(lobbyClient.claimOwnership).toHaveBeenCalledTimes(1);
    expect(claim).toHaveAttribute('aria-disabled', 'true');
    const problem = { type: `https://bliss.example/errors/${type}`, title: 'Refus', status: 409 };
    await act(async () => refuse(new LobbyClientError({ kind: 'validation', status: 409, problem, message: 'Refus' })));
    expect(await screen.findByText(words)).toBeTruthy();
    expect(claim).toHaveFocus();
    expect(claim).not.toHaveAttribute('aria-disabled');
  });

  it('claims ownership directly for a signed-in player', async () => {
    const { lobbyClient } = await goOwnerless({ userId: 'u-1', displayName: 'Lapin 472', capabilities: [] });
    act(() => {
      screen.getByRole('button', { name: 'Reprendre la partie' }).click();
    });
    await waitFor(() => expect(lobbyClient.claimOwnership).toHaveBeenCalledWith(lobbyId));
    expect(screen.queryByText('Connecte-toi pour reprendre la partie')).toBeNull();
  });
});

describe('v2 /lobby/$lobbyId — a seat lost', () => {
  afterEach(localStorageHome.clear);
  const signedIn = { userId: 'u-1', displayName: 'Lapin 472', capabilities: [] };
  const CUT = /^Ta connexion est restée coupée trop longtemps/;
  const SIGNED_OUT = 'Tu n’es plus connecté au compte qui tenait ta place. Demande un nouveau code pour revenir.';

  const GONE = 'Tu n’es plus dans cette partie';
  const refuse = () => act(() => { for (const tell of [...subscribers]) tell({ type: 'error', errorType: 'https://bliss.example/errors/wrong-code', title: 'Refus' }); });
  const enter = async (lobby: Lobby, before: typeof signedIn | null, whoami: AuthClient['whoami']) => {
    const authClient: AuthClient = { ...stubAuthClient, whoami };
    const seat = { ...lobby.players[0]!, playerId: (before?.userId ?? sessionId) as PlayerId };
    const { router, lobbyClient } = makeRouter(async () => ({ ...lobby, players: [seat] }), authClient, localStorageHome);
    renderRouter(router, authClient);
    await act(async () => { await goLobby(router); });
    if (lobby.state === 'WAITING') await screen.findByText(SALON_MARKER);
    else await screen.findByRole('button', { name: 'Options de la grille' });
    return lobbyClient;
  };

  it.each([
    ['still signed in', signedIn, () => Promise.resolve(signedIn), CUT, GONE],
    ['signed out meanwhile', signedIn, () => Promise.resolve(null), SIGNED_OUT, SIGNED_OUT],
    ['who cannot be asked for', signedIn, () => Promise.reject(new Error('offline')), CUT, GONE],
    ['who never signed in', null, () => Promise.resolve(null), CUT, GONE],
  ] as const)('gives its reason to a player %s', async (_who, before, after, inSalon, inGame) => {
    for (const [lobby, words] of [[waitingLobby, inSalon], [inProgressLobby, inGame]] as const) {
      const whoami = vi.fn<AuthClient['whoami']>().mockResolvedValueOnce(before).mockImplementation(after);
      await enter(lobby, before, whoami);
      refuse();
      await waitFor(() => expect(whoami).toHaveBeenCalledTimes(before ? 2 : 1));
      expect(await screen.findByText(words, { ignore: '[aria-hidden]' })).toBeTruthy();
      cleanup();
    }
  });

  it.each([
    ['at once, for an account', true, signedIn],
    ['at once, for a guest', true, null],
    ['on their return, for an account', false, signedIn],
    ['on their return, for a guest', false, null],
  ] as const)('takes the game of a player told %s off all the home keeps', async (_when, atOnce, before) => {
    const player = before?.userId ?? sessionId;
    const kept = (id: string) => ({ id: id as LobbyId, state: 'IN_PROGRESS' as const, playerCount: 1, lastActivityAt: '2026-06-28T15:30:00Z', progress: { solvedCells: 0, totalCells: 1 } });
    localStorageHome.remember({ games: { count: 2, last: { player, since: 1, list: [kept('other'), kept(lobbyId)] } } });
    const lobbyClient = await enter(inProgressLobby, before, () => Promise.resolve(before));
    keepGames(lobbyClient, { player, list: [kept('other'), kept(lobbyId)] as LobbySummary[] });
    if (atOnce) {
      act(() => { for (const tell of [...subscribers]) tell({ type: 'seatGone' }); });
      refuse();
      act(() => { for (const tell of [...dropped]) tell(); });
    }
    refuse();
    const title = await screen.findByRole('heading', { name: GONE });
    await waitFor(() => expect(title).toHaveFocus());
    act(() => { for (const tell of [...subscribers]) tell({ type: 'cellUpdated', sessionId, row: 0, column: 0, letter: 'A', writtenAt: '2026-06-28T16:00:00Z' } as GameEvent); });
    const { count, last } = localStorageHome.load()!.games!;
    expect([count, last!.list.map(({ id }) => id)]).toEqual([1, ['other']]);
    expect(lastGames(lobbyClient)!.list.map(({ id }) => id)).toEqual(['other']);
  });

  it('expects no game any more at the home of a guest who lost the only one', async () => {
    await enter(inProgressLobby, null, () => Promise.resolve(null));
    await waitFor(() => expect(localStorageHome.load()?.games?.count).toBe(1));
    refuse();
    const title = await screen.findByRole('heading', { name: GONE });
    await waitFor(() => expect(title).toHaveFocus());
    expect(localStorageHome.load()?.games?.count).toBe(0);
  });

  it.each([
    ['holds its reason until the answer', 0, SIGNED_OUT],
    ['gives the old reason for good when the answer is too late', 1_600, CUT],
  ])('in the waiting room, %s', async (_what, lateMs, words) => {
    let answer!: (nobody: null) => void;
    const whoami = vi.fn<AuthClient['whoami']>().mockResolvedValueOnce(signedIn).mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    await enter(waitingLobby, signedIn, whoami);
    vi.useFakeTimers();
    try {
      refuse();
      const title = screen.getByRole('heading', { name: 'La partie a continué sans toi' });
      const said = { ignore: '[aria-hidden]' };
      const region = title.parentElement!.querySelector('[role="status"]')!;
      expect(title).toHaveFocus();
      expect(region).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(1_400); });
      expect(screen.queryByText(CUT, said)).toBeNull();
      act(() => { vi.advanceTimersByTime(lateMs); });
      if (lateMs) expect(screen.getByText(CUT, said)).toBeTruthy();
      await act(async () => { answer(null); await Promise.resolve(); });
      expect(region).toContainElement(screen.getByText(words, said));
      expect(title).toHaveFocus();
    } finally { vi.useRealTimers(); }
  });

  it('during a game, keeps the grid until the reason is known, but not for long', async () => {
    const whoami = vi.fn<AuthClient['whoami']>().mockResolvedValueOnce(signedIn).mockReturnValue(new Promise(() => {}));
    await enter(inProgressLobby, signedIn, whoami);
    vi.useFakeTimers();
    try {
      refuse();
      act(() => { vi.advanceTimersByTime(1_400); });
      expect(screen.getByRole('button', { name: 'Options de la grille' })).toBeInTheDocument();
      act(() => { vi.advanceTimersByTime(200); });
      expect(screen.getByRole('heading', { name: GONE })).toHaveFocus();
    } finally { vi.useRealTimers(); }
  });
});

describe('v2 /lobby/$lobbyId — its line in the games the home shows first', () => {
  const summary = (id: string, lastActivityAt: string) => ({ id, code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 7, height: 7 }, playerCount: 1, connectedCount: 1, lastActivityAt, progress: { solvedCells: 0, totalCells: 1 } }) as LobbySummary;
  const other = summary('other', '2026-06-28T15:30:00Z');
  const before = summary(lobbyId, '2026-06-26T15:30:00Z');
  const enter = async (known: LobbySummary[], player: string = sessionId, lobby: Lobby = inProgressLobby) => {
    const { router, lobbyClient } = makeRouter(async () => lobby);
    keepGames(lobbyClient, { player, list: known });
    renderRouter(router);
    await act(async () => { await goLobby(router); });
    await screen.findByRole('button', { name: 'Options de la grille' });
    const list = () => [...lastGames(lobbyClient)!.list].sort((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt)).map(({ id }) => id);
    return { router, list, kept: () => lastGames(lobbyClient)!.list.find(({ id }) => id === lobbyId) };
  };

  it('puts a game just joined first', async () => {
    const { list } = await enter([other]);
    await waitFor(() => expect(list()).toEqual([lobbyId, 'other']));
  });

  it('leaves a game only looked at in its place, and puts it first once somebody writes in it', async () => {
    const { list } = await enter([other, before]);
    expect(list()).toEqual(['other', lobbyId]);
    act(() => { for (const tell of [...subscribers]) tell({ type: 'cellUpdated', sessionId, row: 0, column: 0, letter: 'A', writtenAt: '2026-06-28T16:00:00Z' } as GameEvent); });
    expect(list()).toEqual([lobbyId, 'other']);
  });

  it.each([
    ['keeps the code it had until the new one comes', [other, { ...before, code: 'Z9Y8X7' }], 'Z9Y8X7'],
    ['waits for the code of a game that is new to the list', [other], undefined],
  ])('%s', async (_what, known, code) => {
    const uncoded = { ...inProgressLobby, code: undefined };
    const { kept } = await enter(known, sessionId, uncoded);
    act(() => { for (const tell of [...subscribers]) tell({ type: 'lobbyState', ...uncoded } as GameEvent); });
    expect(kept()?.code).toBe(code);
    act(() => { for (const tell of [...subscribers]) tell({ type: 'lobbyState', ...inProgressLobby } as GameEvent); });
    expect(kept()?.code).toBe('A2B3C4');
  });

  it('writes nothing in the list of somebody else', async () => {
    const { list } = await enter([other], 'u-9');
    expect(list()).toEqual(['other']);
  });
});

describe('v2 /lobby/$lobbyId — what the home will know of a shared game', () => {
  afterEach(localStorageHome.clear);

  const enter = async (lobby: Lobby, authClient: AuthClient = stubAuthClient) => {
    const { router } = makeRouter(async () => lobby, authClient, localStorageHome);
    renderRouter(router, authClient);
    await act(async () => { await goLobby(router); });
  };

  it('remembers that a guest played, and frees the place of a game they left', async () => {
    await enter({ ...inProgressLobby, state: 'COMPLETED' });
    await waitFor(() => expect(localStorageHome.load()).toMatchObject({ playedTogether: true, games: { count: 1 } }));
    act(() => screen.getByRole('button', { name: 'Retour à l’accueil' }).click());
    await screen.findByText('accueil');
    expect(localStorageHome.load()).toMatchObject({ playedTogether: true, games: { count: 0 } });
  });

  it('keeps on the device what was just played, for the next visit to find it first, until it is over', async () => {
    const kept = (id: string, lastActivityAt: string) => ({ id: id as LobbyId, state: 'IN_PROGRESS' as const, playerCount: 1, lastActivityAt, progress: { solvedCells: 0, totalCells: 1 } });
    localStorageHome.remember({ games: { count: 2, last: { player: sessionId, since: 1, list: [kept('other', '2026-06-28T15:30:00Z'), kept(lobbyId, '2026-06-26T15:30:00Z')] } } });
    const ids = () => localStorageHome.load()!.games!.last!.list.slice().sort((a, b) => b.lastActivityAt.localeCompare(a.lastActivityAt)).map(({ id }) => id);
    await enter(inProgressLobby);
    await screen.findByRole('button', { name: 'Options de la grille' });
    expect(ids()).toEqual(['other', lobbyId]);
    act(() => { for (const tell of [...subscribers]) tell({ type: 'cellUpdated', sessionId, row: 0, column: 0, letter: 'A', writtenAt: '2026-06-28T16:00:00Z' } as GameEvent); });
    expect(ids()).toEqual([lobbyId, 'other']);
    expect(JSON.stringify(localStorageHome.load())).not.toMatch(/A2B3C4|pseudonym/);
    act(() => { for (const tell of [...subscribers]) tell({ type: 'lobbyState', ...inProgressLobby, state: 'COMPLETED' } as GameEvent); });
    await waitFor(() => expect(ids()).toEqual(['other']));
  });

  it('keeps nothing for a game that has not started', async () => {
    await enter(waitingLobby);
    await screen.findByText(SALON_MARKER);
    expect(localStorageHome.load()).toBeNull();
  });

  it('keeps nothing for an account, whose games follow it', async () => {
    await enter(inProgressLobby, { ...stubAuthClient, whoami: async () => ({ userId: sessionId, displayName: 'Lapin 472', capabilities: [] }) });
    await screen.findByRole('button', { name: 'Options de la grille' });
    expect(localStorageHome.load()).toBeNull();
  });
});
