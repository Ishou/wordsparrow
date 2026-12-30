import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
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
import { AuthProvider } from '@/ui/components/auth';
import { HomeScreen } from '@/ui/home/HomeScreen';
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

function stubAuthClient(whoami: WhoAmIResult | null): AuthClient {
  return {
    whoami: vi.fn().mockResolvedValue(whoami),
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
  opts: { multiplayer: boolean; lobbyClient?: Partial<LobbyClient>; whoami?: WhoAmIResult | null } = {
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
    <AuthProvider authClient={authClient} getPseudonym={() => 'Renard 423'}>
      {node}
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
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, lobbyRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
    context: { authClient },
  });
  return { lobbyClient, router, ...render(<RouterProvider router={router} />) };
}

afterEach(() => {
  vi.useRealTimers();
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

describe('v2 home co-op entry', () => {
  it('hides the co-op button when the multiplayer flag is off', async () => {
    renderHome({ multiplayer: false });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('button', { name: /à plusieurs/i })).toBeNull();
  });

  it('shows the co-op button when the flag is on', async () => {
    renderHome({ multiplayer: true });
    expect(await screen.findByRole('button', { name: /à plusieurs/i })).toBeInTheDocument();
  });

  it('leads to the page where a code is typed', async () => {
    renderHome({ multiplayer: true });
    fireEvent.click(await screen.findByRole('button', { name: /à plusieurs/i }));
    expect(await screen.findByRole('link', { name: /Rejoins un ami/ })).toHaveAttribute('href', '/join');
  });

  it('co-op button is axe-clean (ADR-0050)', async () => {
    const { container } = renderHome({ multiplayer: true });
    await screen.findByRole('button', { name: /à plusieurs/i });
    await expectAxeClean(container);
  });

  it('prompts a guest to sign in and does not create a lobby', async () => {
    const { lobbyClient } = renderHome({ multiplayer: true });
    await openChoices();
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
    expect(await screen.findByText(/Connecte-toi pour créer une partie/)).toBeInTheDocument();
    expect(lobbyClient.createLobby).not.toHaveBeenCalled();
  });

  it('creates a lobby and navigates to it when the caller is signed in', async () => {
    const { lobbyClient, router } = renderHome({ multiplayer: true, whoami: AUTHED_USER });
    await screen.findByRole('link', { name: 'Ton espace, Renard 423' });
    await openChoices();
    expect(lobbyClient.createLobby).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
    expect(await screen.findByText(/Connecte-toi pour créer une partie/)).toBeInTheDocument();
    expect(lobbyClient.createLobby).toHaveBeenCalled();
    await waitFor(() => expect(screen.getAllByRole('dialog')).toHaveLength(1));
  });

  it('says that the game could not be created, and lets the player try again', async () => {
    const createLobby = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(lobby);
    const { router } = renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { createLobby } });
    await openChoices();
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Impossible de créer la partie. Réessaie.');
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
  });

  it('shows the game already under way in place of the choices', async () => {
    renderHome({ multiplayer: true, whoami: AUTHED_USER, lobbyClient: { createLobby: vi.fn().mockResolvedValue({ ...lobby, state: 'IN_PROGRESS' }) } });
    await openChoices();
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Crée une partie/ }));
    await screen.findByRole('button', { name: /Création…/ });
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await act(async () => answer(lobby));
    expect(router.state.location.pathname).toBe('/');
  });
});
