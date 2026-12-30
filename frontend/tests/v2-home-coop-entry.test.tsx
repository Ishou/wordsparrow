import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { PuzzleRepository } from '@/application';
import { LobbyClientError, type LobbyClient, type LobbySummary } from '@/application/game';
import type { AuthClient, WhoAmIResult } from '@/application/auth';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Lobby, LobbyId, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { takeEarlyPress } from '@/infrastructure/earlyPress';
import { AuthProvider } from '@/ui/components/auth';
import { Toast, ToastProvider } from '@/ui/components/primitives';
import { HomeScreen } from '@/ui/home/HomeScreen';
import { TogetherPage } from '@/ui/home/TogetherPage';
import { expectAxeClean } from '@/test/a11y';

const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const pseudonym = 'Joueur 1234' as Pseudonym;
const lobbyId = '7gQ2xK9p' as LobbyId;

const lobby: Lobby & { readonly id: LobbyId } = {
  id: lobbyId,
  ownerSessionId: sessionId,
  players: [{ playerId: sessionId as unknown as PlayerId, sessionId, pseudonym, joinedAt: '2026-06-27T15:30:00Z' }],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
};

const AUTHED_USER: WhoAmIResult = {
  userId: '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b',
  displayName: 'Renard 423',
  role: 'player',
  capabilities: [],
};

const puzzleRepository: PuzzleRepository = {
  fetchById: () => Promise.resolve(null as never),
  fetchDaily: () => Promise.resolve(null),
  listDailySummaries: () => Promise.resolve({ items: [], hasMore: false }),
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

function stubAuthClient(whoami: WhoAmIResult | null | Error | Promise<WhoAmIResult | null>): AuthClient {
  return {
    whoami: whoami instanceof Error ? vi.fn().mockRejectedValue(whoami) : vi.fn().mockResolvedValue(whoami),
    getMe: vi.fn(),
    updateMe: vi.fn(),
    deleteMe: vi.fn(),
    logout: vi.fn(),
    logoutAll: vi.fn(),
    startEmailOtp: vi.fn(),
    verifyEmailOtp: vi.fn(),
    signInUrl: (provider, returnTo) =>
      `https://auth.test/${provider}?return=${encodeURIComponent(returnTo)}`,
  };
}

function renderHome(
  opts: { multiplayer: boolean; lobbyClient?: Partial<LobbyClient>; whoami?: WhoAmIResult | null | Error | Promise<WhoAmIResult | null>; lastName?: string; path?: string } = {
    multiplayer: false,
  },
) {
  const lobbyClient: LobbyClient = {
    createLobby: vi.fn().mockResolvedValue(lobby),
    getLobby: vi.fn().mockResolvedValue(lobby),
    claimOwnership: vi.fn().mockResolvedValue(lobby),
    relinquishOwnership: vi.fn().mockResolvedValue(lobby),
    leaveLobby: vi.fn().mockResolvedValue(undefined),
    findByCode: vi.fn().mockResolvedValue(lobby),
    listMyLobbies: vi.fn().mockResolvedValue([]),
    listMyLobbiesForUser: vi.fn().mockResolvedValue([]),
    rebindLobbySessions: vi.fn().mockResolvedValue(undefined),
    unbindLobbySessions: vi.fn().mockResolvedValue(undefined),
    ...opts.lobbyClient,
  };
  // Home always mounts inside an AuthProvider in prod (the host gate reads it); a null whoami is the guest/anon case.
  const authClient = stubAuthClient(opts.whoami ?? null);
  const withAuth = (node: ReactNode) => (
    <AuthProvider authClient={authClient} getPseudonym={() => 'Renard 423'} signInMemory={{ load: () => opts.lastName, remember: () => {} }}>
      <ToastProvider>{node}<Toast /></ToastProvider>
    </AuthProvider>
  );
  const rootRoute = createRootRoute();
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () =>
      withAuth(
        <HomeScreen
          puzzleRepository={puzzleRepository}
          soloEntriesStore={emptyStore}
          lobbyClient={opts.multiplayer ? lobbyClient : undefined}
          getSession={opts.multiplayer ? () => ({ sessionId, pseudonym }) : undefined}
        />,
      ),
  });
  // Navigation target for the co-op button; a stub component avoids mounting the real WS lobby.
  const lobbyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/lobby/$lobbyId',
    component: () => <div>salon stub</div>,
  });
  const togetherRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/a-plusieurs',
    component: () => withAuth(<TogetherPage lobbyClient={lobbyClient} getSession={() => ({ sessionId, pseudonym })} authClient={authClient} />),
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, lobbyRoute, togetherRoute]),
    history: createMemoryHistory({ initialEntries: [opts.path ?? '/'] }),
    context: { authClient },
  });
  return { lobbyClient, router, ...render(<RouterProvider router={router} />) };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const summary = (id: string, name: string, hour: number): LobbySummary => ({
  id: id as LobbyId, code: 'A2B3C4', state: 'IN_PROGRESS', gridConfig: { width: 11, height: 11 }, playerCount: 2, connectedCount: 0, lastActivityAt: `2026-06-27T${hour}:00:00Z`,
  progress: { solvedCells: 1, totalCells: 4 }, ownerless: false, owned: false, players: [{ pseudonym, self: true }, { pseudonym: name as Pseudonym, self: false }],
});

// The first render of the file pays for loading every screen, well over a second on a busy machine.
describe('games on the home', () => {
  it('shows the two latest games and leads to the others', async () => {
    const { container } = renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { listMyLobbiesForUser: vi.fn().mockResolvedValue([summary('aaaaaaaa', 'Ana', 10), summary('bbbbbbbb', 'Tom', 12), summary('cccccccc', 'Léa', 11)]) } });
    expect(await screen.findByRole('link', { name: /^Avec Tom/ }, { timeout: 4000 })).toHaveAttribute('href', '/lobby/bbbbbbbb');
    expect(screen.getByRole('link', { name: /^Avec Léa/ })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /^Avec Ana/ })).toBeNull();
    expect(screen.getByRole('link', { name: 'Voir les 3' })).toHaveAttribute('href', '/grilles/multijoueur');
    await expectAxeClean(container);
  });

  it('puts a finished game after those under way, and lets the player leave either', async () => {
    vi.setSystemTime(new Date('2026-06-28T12:00:00Z'));
    const finished = { ...summary('bbbbbbbb', 'Tom', 12), state: 'COMPLETED' as const, lastActivityAt: '2026-06-27T12:00:00Z' };
    renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { listMyLobbiesForUser: vi.fn().mockResolvedValue([finished, summary('aaaaaaaa', 'Ana', 10)]) } });
    const under = await screen.findByRole('link', { name: /^Avec Ana/ }, { timeout: 4000 });
    expect(under.compareDocumentPosition(screen.getByRole('link', { name: /^Avec Tom finie/ }))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole('button', { name: /inviter ou quitter$/ })).toHaveLength(2);
  });

  it('shows no games section to a player who has none', async () => {
    renderHome({ multiplayer: true, whoami: AUTHED_USER });
    await screen.findByRole('link', { name: 'Calendrier' });
    expect(screen.queryByRole('heading', { name: 'Tes parties' })).toBeNull();
  });
});

async function openChoices(): Promise<void> {
  fireEvent.click(await screen.findByRole('button', { name: /à plusieurs/i }));
  await screen.findByRole('dialog', { name: /à plusieurs/i });
}

// The page behind is hidden from readers only a moment after the sheet opens.
const pressCreate = () => fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Crée une partie/ }));

describe('v2 home co-op entry', () => {
  it('hides the co-op button when the multiplayer flag is off', async () => {
    renderHome({ multiplayer: false });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: /à plusieurs/i })).toBeNull();
  });

  it('leads a guest to the page that says what needs an account', async () => {
    renderHome({ multiplayer: true });
    expect(await screen.findByRole('link', { name: /à plusieurs/i })).toHaveAttribute('href', '/a-plusieurs');
  });

  it('leads a player to the page where a code is typed', async () => {
    const { container } = renderHome({ multiplayer: true, whoami: AUTHED_USER });
    await openChoices();
    expect(within(screen.getByRole('dialog')).getByRole('link', { name: /Rejoins un ami/ })).toHaveAttribute('href', '/join');
    await expectAxeClean(container);
  });

  it('creates a lobby and navigates to it when the caller is signed in', async () => {
    const { lobbyClient, router } = renderHome({ multiplayer: true, whoami: AUTHED_USER });
    await screen.findByRole('link', { name: 'Ton espace, Renard 423' });
    await openChoices();
    expect(lobbyClient.createLobby).not.toHaveBeenCalled();
    pressCreate();
    await waitFor(() => {
      expect(lobbyClient.createLobby).toHaveBeenCalledWith({
        ownerSessionId: sessionId,
        ownerPseudonym: pseudonym,
      });
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`);
    });
  });

  it('surfaces the sign-in prompt when createLobby rejects with 401 (expired session)', async () => {
    const { lobbyClient } = renderHome({
      multiplayer: true,
      whoami: AUTHED_USER,
      lobbyClient: {
        createLobby: vi.fn().mockRejectedValue(
          new LobbyClientError({ kind: 'unauthorized', status: 401, problem: null, message: '401' }),
        ),
      },
    });
    await openChoices();
    pressCreate();
    expect(await screen.findByText(/Connecte-toi pour créer une partie/)).toBeInTheDocument();
    expect(lobbyClient.createLobby).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
  });

  it('says that the game could not be created, and lets the player try again', async () => {
    const createLobby = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(lobby);
    const { router } = renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { createLobby } });
    await openChoices();
    pressCreate();
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer la partie. Réessaie.');
    pressCreate();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
  });

  it('shows the game already under way in place of the choices', async () => {
    renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { createLobby: vi.fn().mockResolvedValue({ ...lobby, state: 'IN_PROGRESS' }) } });
    await openChoices();
    pressCreate();
    await screen.findByRole('button', { name: 'Reprendre ma partie' });
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('opens no game for a player who closed the sheet before the answer', async () => {
    let answer: (created: Lobby) => void = () => {};
    const createLobby = vi.fn(() => new Promise<Lobby>((resolve) => { answer = resolve; }));
    const { router } = renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { createLobby } as never });
    await openChoices();
    pressCreate();
    await screen.findByRole('button', { name: /Création…/ });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => answer(lobby));
    expect(router.state.location.pathname).toBe('/');
  });
});

describe('the card to play together, where « Rejoins un ami » is a card too', () => {
  let shown = true;
  const card = () => screen.findByRole('button', { name: /Crée une partie/ });
  const open = (createLobby: LobbyClient['createLobby'], whoami: WhoAmIResult | Error = AUTHED_USER, more: Partial<LobbyClient> = {}) => {
    shown = true;
    vi.stubGlobal('matchMedia', (media: string) => ({ media, matches: media.includes('64rem') && shown, addEventListener: () => {}, removeEventListener: () => {} }));
    return renderHome({ multiplayer: true, whoami, lastName: 'Renard 423', lobbyClient: { createLobby, ...more } });
  };

  it('creates one game, says so on the card, which stays focusable', async () => {
    let answer: (created: typeof lobby) => void = () => {};
    const createLobby = vi.fn(() => new Promise<typeof lobby>((resolve) => { answer = resolve; }));
    const { router, container } = open(createLobby);
    const button = await card();
    await screen.findByRole('link', { name: 'Ton espace, Renard 423' });
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveAccessibleName('Création…');
    expect(button).toHaveAttribute('aria-busy', 'true');
    expect(button).toBeEnabled();
    expect(button).toHaveFocus();
    await expectAxeClean(container);
    fireEvent.click(button);
    // A window made narrower meanwhile opens no choice over the creation either.
    shown = false;
    fireEvent.click(button);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button).toHaveAccessibleName('Création…');
    expect(createLobby).toHaveBeenCalledTimes(1);
    await act(async () => answer(lobby));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
  });

  it('follows the width at the moment of the press', async () => {
    const createLobby = vi.fn().mockResolvedValue(lobby);
    open(createLobby);
    const button = await card();
    shown = false;
    fireEvent.click(button);
    expect(await screen.findByRole('dialog', { name: 'Joue à plusieurs' })).toBeInTheDocument();
    expect(createLobby).not.toHaveBeenCalled();
  });

  it('says that the game could not be created, and creates it at the next press', async () => {
    const createLobby = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(lobby);
    const { router } = open(createLobby);
    fireEvent.click(await card());
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer la partie. Réessaie.');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(await card());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
  });

  it('lists a game created all the same, its answer lost', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([summary('aaaaaaaa', 'Ana', 10)]).mockResolvedValue([summary('aaaaaaaa', 'Ana', 10), summary('bbbbbbbb', 'Tom', 12)]);
    open(vi.fn().mockRejectedValue(new Error('too long')), AUTHED_USER, { listMyLobbiesForUser });
    await screen.findByRole('link', { name: /^Avec Ana/ });
    fireEvent.click(await card());
    expect(await screen.findByRole('link', { name: /^Avec Tom/ })).toBeInTheDocument();
  });

  it('reads the games again once the sheet closes on an answer that was lost', async () => {
    const listMyLobbiesForUser = vi.fn().mockResolvedValueOnce([summary('aaaaaaaa', 'Ana', 10), summary('bbbbbbbb', 'Tom', 12)]).mockResolvedValue([summary('aaaaaaaa', 'Ana', 10)]);
    open(vi.fn().mockResolvedValue({ ...lobby, state: 'IN_PROGRESS' }), AUTHED_USER, { listMyLobbiesForUser, relinquishOwnership: vi.fn().mockRejectedValue(new Error('too long')) });
    await screen.findByRole('link', { name: /^Avec Tom/ });
    fireEvent.click(await card());
    fireEvent.click(await screen.findByRole('button', { name: /en créer une autre/ }));
    await screen.findByRole('alert');
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('link', { name: /^Avec Tom/, hidden: true })).toBeNull());
    await waitFor(async () => expect(await card()).toHaveFocus());
  });

  it('shows the game already under way, and gives the focus back to the card', async () => {
    open(vi.fn().mockResolvedValue({ ...lobby, state: 'IN_PROGRESS' }));
    const button = await card();
    fireEvent.click(button);
    const sheet = await screen.findByRole('dialog', { name: 'Tu as déjà une partie en cours' });
    await waitFor(() => expect(sheet).toContainElement(document.activeElement as HTMLElement));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(button).toHaveFocus());
  });

  it.each([
    ['has ended', AUTHED_USER, 1],
    ['could not be checked', new Error('offline'), 0],
  ])('asks to sign in when the session %s', async (_what, whoami, asked) => {
    const createLobby = vi.fn().mockRejectedValue(new LobbyClientError({ kind: 'unauthorized', status: 401, problem: null, message: '401' }));
    open(createLobby, whoami);
    const button = await card();
    await act(async () => { await Promise.resolve(); });
    fireEvent.click(button);
    expect(await screen.findByRole('dialog', { name: 'Connecte-toi pour créer une partie' })).toBeInTheDocument();
    expect(createLobby).toHaveBeenCalledTimes(asked);
  });

  it.each([['creates', true, 1], ['opens the choices', false, 0]] as const)('%s for a press made before the page was alive', async (_what, wide, times) => {
    const createLobby = vi.fn(() => new Promise<never>(() => {}));
    const root = document.createElement('div');
    root.innerHTML = `<button data-early="new-game" data-pressed="${Date.now()}"></button>`;
    document.body.append(root);
    const repeat = takeEarlyPress(root);
    root.replaceChildren();
    const { container } = open(createLobby);
    shown = wide;
    await card();
    // The page the app drew takes the place of the one pressed.
    root.append(container);
    repeat();
    expect(createLobby).toHaveBeenCalledTimes(times);
    if (!wide) expect(await screen.findByRole('dialog', { name: 'Joue à plusieurs' })).toBeInTheDocument();
  });
});

describe('the page to play together', () => {
  const open = (opts: Partial<Parameters<typeof renderHome>[0]> = {}) => renderHome({ multiplayer: true, path: '/a-plusieurs', ...opts });
  const createButton = () => screen.findByRole('button', { name: 'Créer une partie' });

  it('tells a guest that creating needs a free account, and joining none', async () => {
    const { container, lobbyClient } = open();
    const create = await createButton();
    expect(create).toHaveAccessibleDescription('Compte gratuit');
    fireEvent.click(create);
    expect(await screen.findByRole('dialog', { name: 'Connecte-toi pour créer une partie' })).toBeInTheDocument();
    expect(lobbyClient.createLobby).not.toHaveBeenCalled();
    const join = screen.getByRole('link', { name: 'Rejoindre un ami', hidden: true });
    expect(join).toHaveAttribute('href', '/join');
    expect(join).not.toHaveAccessibleDescription();
    await expectAxeClean(container);
  });

  it('lets a guest join a friend before knowing who they are: only the first button waits', async () => {
    let answer: (player: null) => void = () => {};
    const { container } = open({ whoami: new Promise<null>((resolve) => { answer = resolve; }) });
    expect(await screen.findByRole('status')).toHaveTextContent('Chargement…');
    expect(screen.getByRole('heading', { level: 1, name: 'Joue à plusieurs' })).toBeInTheDocument();
    const join = screen.getByRole('link', { name: 'Rejoindre un ami' });
    expect(join).toHaveAttribute('href', '/join');
    expect(screen.queryByRole('button', { name: /créer une partie/i })).toBeNull();
    await expectAxeClean(container);
    await act(async () => answer(null));
    expect(screen.getByRole('button', { name: 'Créer une partie' })).toBeInTheDocument();
    expect(join).toBeInTheDocument();
  });

  it('creates nothing for a player who has just signed in until they press', async () => {
    const { lobbyClient, router } = open({ whoami: AUTHED_USER });
    const create = await createButton();
    expect(create).not.toHaveAccessibleDescription();
    expect(screen.queryByText('Compte gratuit')).toBeNull();
    expect(lobbyClient.createLobby).not.toHaveBeenCalled();
    fireEvent.click(create);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
    expect(lobbyClient.createLobby).toHaveBeenCalledTimes(1);
  });

  it('asks to sign in again when the session has ended', async () => {
    open({ whoami: AUTHED_USER, lobbyClient: { createLobby: vi.fn().mockRejectedValue(new LobbyClientError({ kind: 'unauthorized', status: 401, problem: null, message: '401' })) } });
    fireEvent.click(await createButton());
    expect(await screen.findByRole('dialog', { name: 'Connecte-toi pour créer une partie' })).toBeInTheDocument();
  });

  it('does not take a player for a guest when the network is away, and says that creating failed', async () => {
    open({ whoami: new Error('offline'), lastName: 'Renard 423', lobbyClient: { createLobby: vi.fn().mockRejectedValue(new Error('offline')) } });
    fireEvent.click(await createButton());
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer la partie. Réessaie.');
  });

  it('shows the game already under way', async () => {
    open({ whoami: AUTHED_USER, lobbyClient: { createLobby: vi.fn().mockResolvedValue({ ...lobby, state: 'IN_PROGRESS' }) } });
    fireEvent.click(await createButton());
    expect(await screen.findByRole('button', { name: 'Reprendre ma partie' })).toBeInTheDocument();
  });
});
