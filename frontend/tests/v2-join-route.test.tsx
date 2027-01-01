import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { RouterProvider, createMemoryHistory, createRouter } from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { expectAxeClean } from '@/test/a11y';
import type { PuzzleRepository, PuzzleSolver } from '@/application';
import type { AuthClient } from '@/application/auth/AuthClient';
import { AuthProvider } from '@/ui/components/auth';
import { LobbyClientError, type GameClient, type LobbyClient } from '@/application/game';
import type { SoloEntriesStore } from '@/application/solo/SoloEntriesStore';
import type { Lobby, LobbyId, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { Route as RootRoute } from '@/ui/routes/__root';
import { Route as AppLayoutRoute } from '@/ui/routes/app-layout';
import { Route as JoinRoute, joinLoaderRetryPolicy } from '@/ui/routes/join.$code';
import { Route as LobbyRoute } from '@/ui/routes/lobby.$lobbyId';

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
const stubGameClient: GameClient = {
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
  subscribe: () => () => {},
  subscribeDrops: () => () => {},
  subscribeConnectionState: () => () => {},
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

const makeInMemoryStash = () => {
  const map = new Map<string, string>();
  return {
    stash(id: string, code: string) { map.set(id, code); },
    read(id: string) { return map.get(id) ?? null; },
    clear(id: string) { map.delete(id); },
  };
};

function renderJoin(initialEntry: string, lobbyClientOverrides: Partial<LobbyClient> = {}, authClient: AuthClient = stubAuthClient) {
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
    ...lobbyClientOverrides,
  };
  const stash = makeInMemoryStash();
  const setPseudonym = vi.fn();
  const puzzleRepository: PuzzleRepository = {
    fetchById: () => Promise.resolve(null as never),
    fetchDaily: () => Promise.resolve(null),
    listDailySummaries: () => Promise.resolve({ items: [], hasMore: false }),
  };
  const routeTree = RootRoute.addChildren([
    AppLayoutRoute.addChildren([JoinRoute, LobbyRoute]),
  ]);
  const router = createRouter({
    routeTree,
    history: createMemoryHistory({ initialEntries: [initialEntry] }),
    context: {
      puzzleRepository,
      puzzleSolver: stubPuzzleSolver,
      sessionClient: {
        eraseSession: () => Promise.resolve({ deleted: 0 }),
        getSessionId: () => 'test-session-id',
        clearLocalSession: () => {},
      },
      soloEntriesStore: emptyStore,
      lobbyClient,
      gameClient: stubGameClient,
      getSession: () => ({ sessionId, pseudonym }),
      setPseudonym,
      lobbyJoinCodeStash: stash,
    },
  });
  return {
    router,
    lobbyClient,
    stash,
    setPseudonym,
    ...render(
      <AuthProvider authClient={authClient} getPseudonym={() => pseudonym}>
        <RouterProvider router={router} />
      </AuthProvider>,
    ),
  };
}

beforeEach(() => {
  joinLoaderRetryPolicy.reset();
});

afterEach(() => {
  vi.restoreAllMocks();
});

const camille = { ...lobby.players[0]!, playerId: 'p-camille' as PlayerId, sessionId: 's-camille' as SessionId, pseudonym: 'Camille' as Pseudonym };
const gameOfCamille = { ...lobby, ownerSessionId: camille.sessionId, players: [camille] };
const invited = { findByCode: vi.fn().mockResolvedValue(gameOfCamille), getLobby: vi.fn().mockResolvedValue(gameOfCamille) };

describe('v2 /join/$code route', () => {
  it('takes no seat until the invited player asks for one', async () => {
    invited.findByCode.mockResolvedValue(gameOfCamille);
    invited.getLobby.mockResolvedValue(gameOfCamille);
    const { container, lobbyClient, stash, router } = renderJoin('/join/A2B3C4', invited);
    expect(await screen.findByText('Avec Camille')).toBeTruthy();
    await expectAxeClean(container);
    // Nothing to go back to: the name says where the link led.
    expect(screen.getByRole('link', { name: /WordSparrow/ }).getAttribute('href')).toBe('/');
    expect(screen.queryByRole('link', { name: 'Retour' })).toBeNull();
    expect(router.state.location.pathname).toBe('/join/A2B3C4');
    expect(stash.read(lobbyId)).toBeNull();
    expect(lobbyClient.getLobby).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Rejoindre la partie' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
    expect(stash.read(lobbyId)).toBe('A2B3C4');
  });

  it.each([['Léa', ['Léa']], ['  Léa  ', ['Léa']], ['   ', []], ['Joueur 1234', []]])('lets a guest play under the name « %s »', async (typed, kept) => {
    invited.findByCode.mockResolvedValue(gameOfCamille);
    invited.getLobby.mockResolvedValue(gameOfCamille);
    const { setPseudonym, router } = renderJoin('/join/A2B3C4', invited);
    const name = await screen.findByLabelText<HTMLInputElement>('Ton pseudo');
    expect(name.value).toBe('Joueur 1234');
    fireEvent.change(name, { target: { value: typed } });
    fireEvent.click(screen.getByRole('button', { name: 'Rejoindre la partie' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
    expect(setPseudonym.mock.calls.flat()).toEqual(kept);
  });

  it('asks no name of a player who has an account', async () => {
    invited.findByCode.mockResolvedValue(gameOfCamille);
    renderJoin('/join/A2B3C4', invited, { ...stubAuthClient, whoami: () => Promise.resolve({ userId: 'u-1', displayName: 'Mésange', capabilities: [] } as never) });
    await screen.findByText('Avec Camille');
    await waitFor(() => expect(screen.queryByLabelText('Ton pseudo')).toBeNull());
  });

  it('lets in at once who has just typed the code', async () => {
    invited.findByCode.mockResolvedValue(gameOfCamille);
    invited.getLobby.mockResolvedValue(gameOfCamille);
    const { router } = renderJoin('/', invited);
    await router.navigate({ to: '/join/$code', params: { code: 'A2B3C4' }, state: { codeTyped: true } });
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`));
  });

  it('takes a player who already has a seat straight back to the game', async () => {
    const { lobbyClient, stash, router } = renderJoin('/join/A2B3C4');
    await waitFor(() => {
      expect(lobbyClient.findByCode).toHaveBeenCalledWith('A2B3C4');
    });
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`);
    });
    expect(stash.read(lobbyId)).toBe('A2B3C4');
  });

  it('shows an error for a not-found code', async () => {
    renderJoin('/join/Z9Z9Z9', {
      findByCode: vi
        .fn()
        .mockRejectedValue(
          new LobbyClientError({ kind: 'not-found', status: 404, problem: null, message: 'gone' }),
        ),
    });
    expect(await screen.findByText('Code invalide ou partie expirée.')).toBeTruthy();
    expect(screen.getAllByRole('button').map((action) => action.textContent)).toEqual(['Jouer la grille du jour', 'Entrer un autre code']);
  });

  it('rejects a malformed code at parse-time without calling findByCode', async () => {
    const { lobbyClient } = renderJoin('/join/!!');
    expect(await screen.findByText('Code invalide ou partie expirée.')).toBeTruthy();
    expect(lobbyClient.findByCode).not.toHaveBeenCalled();
  });

  it('auto-retries a transient findByCode failure instead of claiming the code is bad', async () => {
    const findByCode = vi
      .fn<LobbyClient['findByCode']>()
      .mockRejectedValueOnce(
        new LobbyClientError({ kind: 'upstream-unavailable', status: null, problem: null, message: 'net' }),
      )
      .mockResolvedValue(lobby);
    const { router } = renderJoin('/join/A2B3C4', { findByCode });

    // The instant silent retry lands and the redirect proceeds — the bad-code screen never renders.
    await waitFor(() => {
      expect(router.state.location.pathname).toBe(`/lobby/${lobbyId}`);
    });
    expect(findByCode).toHaveBeenCalledTimes(2);
    expect(screen.queryByText('Code invalide ou partie expirée.')).toBeNull();
  });

  it('shows « Reconnexion… » with a « Réessayer » CTA while findByCode keeps failing', async () => {
    renderJoin('/join/A2B3C4', {
      findByCode: vi.fn().mockRejectedValue(
        new LobbyClientError({ kind: 'transient', status: 502, problem: null, message: '5xx' }),
      ),
    });
    expect(await screen.findByText('Reconnexion…')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Réessayer' })).toBeTruthy();
    expect(screen.queryByText('Code invalide ou partie expirée.')).toBeNull();
  });

  it('V2JoinError is axe-clean (ADR-0050)', async () => {
    const { container } = renderJoin('/join/Z9Z9Z9', {
      findByCode: vi.fn().mockRejectedValue(
        new LobbyClientError({ kind: 'not-found', status: 404, problem: null, message: 'gone' }),
      ),
    });
    await screen.findByText('Code invalide ou partie expirée.');
    await expectAxeClean(container);
  });
});
