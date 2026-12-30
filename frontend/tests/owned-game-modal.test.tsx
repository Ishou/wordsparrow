import { StrictMode } from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { describe, expect, it, vi } from 'vitest';
import { LobbyClientError, type LobbyClient } from '@/application/game';
import type { Lobby, LobbyId, Player, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { useCreateOrResume } from '@/ui/components/lobby/useCreateOrResume';
import { OwnedGameModal } from '@/ui/v2/multiplayer/OwnedGameModal';
import { expectAxeClean } from '@/test/a11y';

const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const pseudonym = 'Joueur 1234' as Pseudonym;
const ownedId = '7gQ2xK9p' as LobbyId;
const freshId = '8hR3yL0q' as LobbyId;

const self: Player = { playerId: sessionId as unknown as PlayerId, sessionId, pseudonym, joinedAt: '2026-06-27T15:30:00Z' };
const peerSessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
const peer: Player = {
  playerId: peerSessionId as unknown as PlayerId,
  sessionId: peerSessionId,
  pseudonym: 'Amie' as Pseudonym,
  joinedAt: '2026-06-27T15:30:01Z',
};

const ownedGame = (players: readonly Player[]): Lobby & { readonly id: LobbyId } => ({
  id: ownedId,
  ownerSessionId: sessionId,
  players: [...players],
  state: 'IN_PROGRESS',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
});

const freshLobby: Lobby & { readonly id: LobbyId } = {
  id: freshId,
  ownerSessionId: sessionId,
  players: [self],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'Z9Y8X7',
};

// Minimal host: exposes the hook's create trigger and renders the modal
// exactly as the real create sites do — no auth gate, so create runs once
// per click and the once-mocks aren't drained by the whoami re-click dance.
const onError = vi.fn();

function Harness({ lobbyClient }: { lobbyClient: LobbyClient }) {
  const coop = useCreateOrResume({
    lobbyClient,
    getSession: () => ({ sessionId, pseudonym }),
    onError,
  });
  return (
    <>
      <button type="button" onClick={coop.createOrResume}>créer</button>
      <OwnedGameModal
        lobby={coop.ownedGame}
        onRejoindre={coop.rejoindre}
        onStartNew={coop.startNewGame}
        onClose={coop.dismiss}
        startingNew={coop.startingNew}
        failed={coop.startFailed}
      />
    </>
  );
}

function renderHarness(opts: {
  createLobby: LobbyClient['createLobby'];
  relinquishOwnership?: LobbyClient['relinquishOwnership'];
  loadLobbyPage?: () => Promise<void>;
}) {
  const lobbyClient: LobbyClient = {
    createLobby: opts.createLobby,
    getLobby: vi.fn().mockResolvedValue(freshLobby),
    claimOwnership: vi.fn().mockResolvedValue(freshLobby),
    relinquishOwnership: opts.relinquishOwnership ?? vi.fn().mockResolvedValue(ownedGame([self])),
    leaveLobby: vi.fn().mockResolvedValue(undefined),
    findByCode: vi.fn().mockResolvedValue(freshLobby),
    listMyLobbies: vi.fn().mockResolvedValue([]),
    listMyLobbiesForUser: vi.fn().mockResolvedValue([]),
    rebindLobbySessions: vi.fn().mockResolvedValue(undefined),
    unbindLobbySessions: vi.fn().mockResolvedValue(undefined),
  };
  const rootRoute = createRootRoute();
  const homeRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => <Harness lobbyClient={lobbyClient} />,
  });
  const lobbyRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/lobby/$lobbyId',
    loader: opts.loadLobbyPage,
    component: () => <div>salon stub</div>,
  });
  const elsewhere = createRoute({ getParentRoute: () => rootRoute, path: '/aide', component: () => <div>ailleurs</div> });
  const router = createRouter({
    routeTree: rootRoute.addChildren([homeRoute, lobbyRoute, elsewhere]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return { lobbyClient, router, ...render(<StrictMode><RouterProvider router={router} /></StrictMode>) };
}

const create = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'créer' }));
};

describe('OwnedGameModal / useCreateOrResume (ADR-0098 §6)', () => {
  it('shows the informational modal instead of navigating when create resolves to an owned IN_PROGRESS game', async () => {
    const { router } = renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self])) });
    await create();
    expect(await screen.findByRole('button', { name: 'Reprendre ma partie' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/');
  });

  it('navigates straight into a fresh WAITING lobby without a modal', async () => {
    const { router } = renderHarness({ createLobby: vi.fn().mockResolvedValue(freshLobby) });
    await create();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
    expect(screen.queryByText(/Tu as déjà une partie en cours/)).toBeNull();
  });

  it('says in good French when an older game began', async () => {
    const begun = { ...ownedGame([self, peer]), game: { startedAt: '2020-01-02T12:00:00Z' } as Lobby['game'] };
    renderHarness({ createLobby: vi.fn().mockResolvedValue(begun) });
    await create();
    expect(await screen.findByText('Avec Amie, commencée le 2 janvier')).toBeInTheDocument();
  });

  it('offers "Reprendre ma partie" which navigates into the owned game', async () => {
    const { router } = renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self])) });
    await create();
    fireEvent.click(await screen.findByRole('button', { name: 'Reprendre ma partie' }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${ownedId}`));
  });

  it('always offers the fresh-start, alone or with peers (ADR-0098 §6 amendment)', async () => {
    const alone = renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self])) });
    await create();
    expect(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ })).toBeTruthy();
    alone.unmount();

    renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self, peer])) });
    await create();
    await screen.findByRole('button', { name: 'Reprendre ma partie' });
    expect(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ })).toBeTruthy();
  });

  it('relinquishes via the REST endpoint, then creates and navigates to the new game', async () => {
    const relinquishOwnership = vi.fn().mockResolvedValue(ownedGame([self]));
    const createLobby = vi
      .fn()
      .mockResolvedValueOnce(ownedGame([self]))
      .mockResolvedValueOnce(freshLobby);
    const { router } = renderHarness({ createLobby, relinquishOwnership });
    await create();
    fireEvent.click(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
    expect(relinquishOwnership).toHaveBeenCalledWith(ownedId);
    expect(createLobby).toHaveBeenCalledTimes(2);
    // Relinquish must resolve before the second (fresh) create — no WS-vs-REST race.
    expect(relinquishOwnership.mock.invocationCallOrder[0]).toBeLessThan(
      createLobby.mock.invocationCallOrder[1],
    );
  });

  const later = <T,>() => { let answer: (value: T) => void = () => {}; return { asked: new Promise<T>((resolve) => { answer = resolve; }), answer: (value: T) => act(async () => answer(value)) }; };
  const leave = async (router: ReturnType<typeof renderHarness>['router']) => {
    await act(() => router.navigate({ to: '/aide' }));
    expect(await screen.findByText('ailleurs')).toBeInTheDocument();
  };

  it('leaves a player where they went while the game was being created', async () => {
    const slow = later<Lobby & { readonly id: LobbyId }>();
    const { router } = renderHarness({ createLobby: vi.fn(() => slow.asked) });
    await create();
    await leave(router);
    await slow.answer(freshLobby);
    expect(router.state.location.pathname).toBe('/aide');
  });

  it('leaves them there while another game was being started, before or after the old one is given up', async () => {
    const slow = later<Lobby & { readonly id: LobbyId }>();
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockReturnValueOnce(slow.asked);
    const first = renderHarness({ createLobby });
    await create();
    fireEvent.click(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ }));
    await waitFor(() => expect(createLobby).toHaveBeenCalledTimes(2));
    await leave(first.router);
    await slow.answer(freshLobby);
    expect(first.router.state.location.pathname).toBe('/aide');
    first.unmount();

    const givenUp = later<Lobby & { readonly id: LobbyId }>();
    const createAgain = vi.fn().mockResolvedValue(ownedGame([self]));
    const second = renderHarness({ createLobby: createAgain, relinquishOwnership: vi.fn(() => givenUp.asked) });
    await create();
    fireEvent.click(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ }));
    await leave(second.router);
    await givenUp.answer(ownedGame([self]));
    expect(createAgain).toHaveBeenCalledTimes(1);
    expect(second.router.state.location.pathname).toBe('/aide');
  });

  it('stays busy until the page of the new game is there: a second press or Escape does nothing', async () => {
    let arrive = () => {};
    const relinquishOwnership = vi.fn().mockResolvedValue(ownedGame([self]));
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockResolvedValue(freshLobby);
    const { router } = renderHarness({ createLobby, relinquishOwnership, loadLobbyPage: () => new Promise((resolve) => { arrive = resolve; }) });
    await create();
    const startNew = await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ });
    fireEvent.click(startNew);
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
    fireEvent.click(startNew);
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    await act(async () => {});
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(createLobby).toHaveBeenCalledTimes(2);
    expect(relinquishOwnership).toHaveBeenCalledTimes(1);
    await act(async () => arrive());
    expect(await screen.findByText('salon stub')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('can be tried again when the page of the new game does not open', async () => {
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockResolvedValue(freshLobby);
    const { router } = renderHarness({ createLobby });
    await create();
    const startNew = await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ });
    vi.spyOn(router, 'navigate').mockRejectedValueOnce(new Error('offline'));
    fireEvent.click(startNew);
    await waitFor(() => expect(createLobby).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await create();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
  });

  const startNewButton = () => screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ });

  it('says in the sheet that the server failed while the game was still theirs, and can be tried again', async () => {
    onError.mockClear();
    const relinquishOwnership = vi.fn().mockRejectedValueOnce(new Error('503')).mockResolvedValue(ownedGame([self]));
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockResolvedValue(freshLobby);
    const { router, baseElement } = renderHarness({ createLobby, relinquishOwnership });
    await create();
    const startNew = await startNewButton();
    startNew.focus();
    fireEvent.click(startNew);
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Impossible de créer la partie. Réessaie.');
    expect(screen.getByRole('dialog')).toContainElement(alert);
    expect(startNew).toHaveFocus();
    expect(onError).not.toHaveBeenCalled();
    await expectAxeClean(baseElement);
    fireEvent.click(startNew);
    expect(screen.queryByRole('alert')).toBeNull();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
  });

  it('closes when the old game is given up and the new one fails: the next press only creates', async () => {
    onError.mockClear();
    const failure = new Error('503');
    const relinquishOwnership = vi.fn().mockResolvedValue(ownedGame([self]));
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockRejectedValueOnce(failure).mockResolvedValue(freshLobby);
    const { router } = renderHarness({ createLobby, relinquishOwnership });
    await create();
    fireEvent.click(await startNewButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(onError).toHaveBeenCalledExactlyOnceWith(failure);
    await create();
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
    expect(relinquishOwnership).toHaveBeenCalledTimes(1);
  });

  it.each([[403, 'validation'], [404, 'not-found']] as const)('goes on when the old game was already given up, its answer lost (%s)', async (status, kind) => {
    const relinquishOwnership = vi.fn().mockRejectedValue(new LobbyClientError({ kind, status, problem: null, message: 'gone' }));
    const createLobby = vi.fn().mockResolvedValueOnce(ownedGame([self])).mockResolvedValue(freshLobby);
    const { router } = renderHarness({ createLobby, relinquishOwnership });
    await create();
    fireEvent.click(await startNewButton());
    await waitFor(() => expect(router.state.location.pathname).toBe(`/lobby/${freshId}`));
  });

  it('leaves a session that has ended to the page', async () => {
    onError.mockClear();
    const ended = new LobbyClientError({ kind: 'unauthorized', status: 401, problem: null, message: '401' });
    renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self])), relinquishOwnership: vi.fn().mockRejectedValue(ended) });
    await create();
    fireEvent.click(await startNewButton());
    await waitFor(() => expect(onError).toHaveBeenCalledExactlyOnceWith(ended));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('re-opens the modal instead of navigating when the fresh create still returns an IN_PROGRESS game', async () => {
    const relinquishOwnership = vi.fn().mockResolvedValue(ownedGame([self]));
    const createLobby = vi
      .fn()
      .mockResolvedValueOnce(ownedGame([self]))
      .mockResolvedValueOnce(ownedGame([self]));
    const { router } = renderHarness({ createLobby, relinquishOwnership });
    await create();
    fireEvent.click(await screen.findByRole('button', { name: /Quitter celle-ci et en créer une autre/ }));
    await waitFor(() => expect(createLobby).toHaveBeenCalledTimes(2));
    expect(router.state.location.pathname).toBe('/');
    expect(await screen.findByRole('button', { name: 'Reprendre ma partie' })).toBeTruthy();
  });

  it('the owned-game modal is axe-clean (ADR-0050)', async () => {
    const { baseElement } = renderHarness({ createLobby: vi.fn().mockResolvedValue(ownedGame([self])) });
    await create();
    await screen.findByRole('button', { name: 'Reprendre ma partie' });
    await expectAxeClean(baseElement);
  });
});
