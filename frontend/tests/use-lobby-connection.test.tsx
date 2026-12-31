import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  type ConnectionState,
  type GameClient,
  type GameEvent,
} from '@/application/game';
import type {
  GamePuzzle,
  GridConfig,
  Instant,
  Letter,
  Lobby,
  LobbyId,
  PlayerId,
  Pseudonym,
  SessionId,
} from '@/domain/game';
import {
  type LobbyConnectionArgs,
  useLobbyConnection,
} from '@/ui/components/lobby/useLobbyConnection';

const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const otherSessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon fixtures: playerId equals sessionId (ADR-0066 (e)).
const currentPlayerId = sessionId as unknown as PlayerId;
const otherPlayerId = otherSessionId as unknown as PlayerId;
const pseudonym = 'Hôte' as Pseudonym;
const lobbyId = '7gQ2xK9p' as LobbyId;

const baseLobby: Lobby = {
  ownerSessionId: sessionId,
  players: [{ playerId: currentPlayerId, sessionId, pseudonym, joinedAt: '2026-05-02T15:30:00Z' as Instant }],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
};

const puzzle: GamePuzzle = {
  id: 'p1',
  title: 'Test',
  language: 'fr',
  width: 1,
  height: 1,
  hintsAllowed: 0,
  cells: [{ kind: 'letter', position: { row: 0, column: 0 }, letter: null }],
  clues: [],
  createdAt: '2026-05-02T15:31:00Z' as Instant,
};

interface FakeGameClient extends GameClient {
  readonly connectCalls: Array<{ lobbyId: LobbyId; code?: string }>;
  readonly disconnectCalls: { count: number };
  readonly renameCalls: Pseudonym[];
  readonly setGridConfigCalls: GridConfig[];
  readonly startGameCalls: { count: number };
  readonly rotateCalls: { count: number };
  readonly removed: PlayerId[];
  readonly rematchCalls: { count: number };
  readonly returnToSalonCalls: { count: number };
  readonly leaveCalls: { count: number };
  readonly cellUpdateCalls: Array<{ row: number; column: number; letter: Letter | null; puzzleId?: string }>;
  readonly cellFocusCalls: Array<{
    row: number | null;
    column: number | null;
    direction: 'across' | 'down' | null;
  }>;
  readonly subscriberCount: () => number;
  readonly dispatch: (event: GameEvent) => void;
  readonly dispatchConnectionState: (state: ConnectionState) => void;
  readonly dispatchDrop: () => void;
}

const makeFakeGameClient = (): FakeGameClient => {
  const subscribers = new Set<(e: GameEvent) => void>();
  const connectionSubscribers = new Set<(s: ConnectionState) => void>();
  const dropSubscribers = new Set<() => void>();
  let connectionState: ConnectionState = 'connecting';
  const connectCalls: Array<{ lobbyId: LobbyId; code?: string }> = [];
  const disconnectCalls = { count: 0 };
  const renameCalls: Pseudonym[] = [];
  const setGridConfigCalls: GridConfig[] = [];
  const startGameCalls = { count: 0 };
  const rotateCalls = { count: 0 };
  const removed: PlayerId[] = [];
  const rematchCalls = { count: 0 };
  const returnToSalonCalls = { count: 0 };
  const leaveCalls = { count: 0 };
  const cellUpdateCalls: Array<{ row: number; column: number; letter: Letter | null; puzzleId?: string }> = [];
  const cellFocusCalls: Array<{
    row: number | null;
    column: number | null;
    direction: 'across' | 'down' | null;
  }> = [];
  return {
    connectCalls,
    disconnectCalls,
    renameCalls,
    setGridConfigCalls,
    startGameCalls,
    rotateCalls,
    removed,
    rematchCalls,
    returnToSalonCalls,
    leaveCalls,
    cellUpdateCalls,
    cellFocusCalls,
    subscriberCount: () => subscribers.size,
    dispatch: (event) => { for (const s of [...subscribers]) s(event); },
    dispatchConnectionState: (state) => {
      connectionState = state;
      for (const s of [...connectionSubscribers]) s(state);
    },
    dispatchDrop: () => { for (const s of [...dropSubscribers]) s(); },
    subscribeDrops: (handler) => { dropSubscribers.add(handler); return () => { dropSubscribers.delete(handler); }; },
    connect: (args) => { connectCalls.push({ lobbyId: args.lobbyId, code: args.code }); return Promise.resolve(); },
    joinLobby: () => {},
    renameSelf: (p) => { renameCalls.push(p); },
    setGridConfig: (config) => { setGridConfigCalls.push(config); },
    setMode: () => {},
    startGame: () => { startGameCalls.count += 1; },
    cellUpdate: (row, column, letter, puzzleId) => { cellUpdateCalls.push({ row, column, letter, puzzleId }); },
    cellFocus: (row, column, direction) => { cellFocusCalls.push({ row, column, direction }); },
    leaveLobby: () => { leaveCalls.count += 1; },
    rotateCode: () => { rotateCalls.count += 1; },
    removePlayer: (playerId) => { removed.push(playerId); },
    rematch: () => { rematchCalls.count += 1; },
    returnToSalon: () => { returnToSalonCalls.count += 1; },
    giveUp: () => {},
    disconnect: () => { disconnectCalls.count += 1; },
    subscribe: (handler) => { subscribers.add(handler); return () => { subscribers.delete(handler); }; },
    subscribeConnectionState: (handler) => {
      connectionSubscribers.add(handler);
      handler(connectionState);
      return () => { connectionSubscribers.delete(handler); };
    },
  };
};

const makeArgs = (
  gameClient: FakeGameClient,
  overrides: Partial<LobbyConnectionArgs> = {},
): LobbyConnectionArgs => ({
  lobbyId,
  initialLobby: baseLobby,
  gameClient,
  getSession: () => ({ sessionId, pseudonym }),
  currentPlayerId,
  setPersistedPseudonym: vi.fn(),
  lobbyJoinCodeStash: { read: () => null, clear: () => {} },
  showToast: vi.fn(),
  dismissToast: vi.fn(),
  announce: vi.fn(),
  onJoinDenied: vi.fn(),
  ...overrides,
});

afterEach(() => vi.restoreAllMocks());

describe('useLobbyConnection lifecycle', () => {
  it('connects on mount with the lobby id and disconnects on unmount', () => {
    const gameClient = makeFakeGameClient();
    const { unmount } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    expect(gameClient.connectCalls).toEqual([{ lobbyId, code: undefined }]);
    expect(gameClient.disconnectCalls.count).toBe(0);
    unmount();
    expect(gameClient.disconnectCalls.count).toBe(1);
    expect(gameClient.subscriberCount()).toBe(0);
  });

  it('ADR-0066 (e): does not tear down the WS when auth resolves currentPlayerId post-mount (authed deep-link)', () => {
    const gameClient = makeFakeGameClient();
    // All seams stable across renders (as the real route provides them); only `currentPlayerId` flips — as it does when AuthProvider resolves whoami (anon sessionId → account userId) on an authed deep-link.
    const baseArgs = makeArgs(gameClient);
    const { rerender } = renderHook(
      ({ playerId }) => useLobbyConnection({ ...baseArgs, currentPlayerId: playerId }),
      { initialProps: { playerId: currentPlayerId } },
    );
    expect(gameClient.connectCalls).toHaveLength(1);
    act(() => {
      rerender({ playerId: '11111111-1111-1111-1111-111111111111' as unknown as PlayerId });
    });
    // The identity flip must not re-run the connect effect: no extra connect, no disconnect (which would fire a spurious "Connexion perdue" toast).
    expect(gameClient.connectCalls).toHaveLength(1);
    expect(gameClient.disconnectCalls.count).toBe(0);
  });

  it('passes the stashed join code into connect', () => {
    const gameClient = makeFakeGameClient();
    renderHook(() =>
      useLobbyConnection(
        makeArgs(gameClient, {
          lobbyJoinCodeStash: { read: () => 'ZZ9YY8', clear: () => {} },
        }),
      ),
    );
    expect(gameClient.connectCalls[0]!.code).toBe('ZZ9YY8');
  });

  it('starts joinConfirmed when the local session is already in the snapshot', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    expect(result.current.joinConfirmed).toBe(true);
  });

  it('flips joinConfirmed on the local playerJoined frame', () => {
    const gameClient = makeFakeGameClient();
    const lobbyWithoutSelf: Lobby = {
      ...baseLobby,
      ownerSessionId: otherSessionId,
      players: [{ playerId: otherPlayerId, sessionId: otherSessionId, pseudonym: 'Autre' as Pseudonym, joinedAt: '2026-05-02T15:30:00Z' as Instant }],
    };
    const { result } = renderHook(() =>
      useLobbyConnection(makeArgs(gameClient, { initialLobby: lobbyWithoutSelf })),
    );
    expect(result.current.joinConfirmed).toBe(false);
    act(() => {
      gameClient.dispatch({ type: 'playerJoined', playerId: currentPlayerId, sessionId, pseudonym, joinedAt: '2026-05-02T15:30:05Z' as Instant });
    });
    expect(result.current.joinConfirmed).toBe(true);
  });

  it('ADR-0066 (e): flips joinConfirmed once currentPlayerId resolves post-mount to an already-seated account (authed deep-link race)', () => {
    const gameClient = makeFakeGameClient();
    const accountPlayerId = '11111111-1111-1111-1111-111111111111' as unknown as PlayerId;
    // The loader snapshot already lists the account's seat (a prior WS join), but the first render — before AuthProvider's whoami() settles — still computes currentPlayerId as the anon sessionId, so the mount-time membership check misses it. The server's reconnect branch never re-emits playerJoined (LobbyUseCases.kt), so nothing else can flip this.
    const lobbyWithAccountSeat: Lobby = {
      ...baseLobby,
      players: [{ playerId: accountPlayerId, sessionId, pseudonym, joinedAt: '2026-05-02T15:30:00Z' as Instant }],
    };
    const baseArgs = makeArgs(gameClient, { initialLobby: lobbyWithAccountSeat });
    const { result, rerender } = renderHook(
      ({ playerId }) => useLobbyConnection({ ...baseArgs, currentPlayerId: playerId }),
      { initialProps: { playerId: currentPlayerId } },
    );
    expect(result.current.joinConfirmed).toBe(false);
    act(() => {
      rerender({ playerId: accountPlayerId });
    });
    expect(result.current.joinConfirmed).toBe(true);
  });
});

describe('useLobbyConnection view reduction', () => {
  it('folds dispatched events into the view via reduceLobby', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => {
      gameClient.dispatch({ type: 'playerJoined', playerId: otherPlayerId, sessionId: otherSessionId, pseudonym: 'Joueur' as Pseudonym, joinedAt: '2026-05-02T15:30:01Z' as Instant });
    });
    expect(result.current.view.lobby.players).toHaveLength(2);
    act(() => {
      gameClient.dispatch({ type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant });
    });
    expect(result.current.view.lobby.state).toBe('IN_PROGRESS');
    expect(result.current.gridPuzzle).not.toBeNull();
  });

  it('opens the modal duration on gameSolved and closeModal dismisses it', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => {
      gameClient.dispatch({ type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant });
      gameClient.dispatch({ type: 'gameSolved', durationMs: 42_000, finalEntries: [] });
    });
    expect(result.current.view.lobby.state).toBe('COMPLETED');
    expect(result.current.view.durationMs).toBe(42_000);
    expect(result.current.view.modalDismissed).toBe(false);
    act(() => result.current.actions.closeModal());
    expect(result.current.view.modalDismissed).toBe(true);
  });
});

describe('useLobbyConnection actions', () => {
  it('start() flips isStarting and calls gameClient.startGame; gameStarted clears it', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.start());
    expect(gameClient.startGameCalls.count).toBe(1);
    expect(result.current.isStarting).toBe(true);
    act(() => {
      gameClient.dispatch({ type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant });
    });
    expect(result.current.isStarting).toBe(false);
  });

  it('rename() forwards to renameSelf', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.rename('Nouveau' as Pseudonym));
    expect(gameClient.renameCalls).toEqual(['Nouveau']);
  });

  it('setGridConfig() forwards both axes', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.setGridConfig(9, 11));
    expect(gameClient.setGridConfigCalls).toEqual([{ width: 9, height: 11 }]);
  });

  it('rotateCode() flips isRotating and clears it on a fresh code snapshot', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.rotateCode());
    expect(gameClient.rotateCalls.count).toBe(1);
    expect(result.current.isRotating).toBe(true);
    act(() => {
      gameClient.dispatch({
        type: 'lobbyState',
        players: baseLobby.players,
        ownerSessionId: sessionId,
        state: 'WAITING',
        gridConfig: { width: 7, height: 7 },
        code: 'NEW123',
        game: null,
      });
    });
    expect(result.current.isRotating).toBe(false);
  });

  it('leave() forwards to gameClient.leaveLobby without disconnecting itself', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.leave());
    expect(gameClient.leaveCalls.count).toBe(1);
    // leave() owns no navigation/teardown — the caller navigates, unmount disconnects.
    expect(gameClient.disconnectCalls.count).toBe(0);
  });

  it('rematch() and returnToSalon() forward to the game client (ADR-0113)', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.rematch());
    expect(gameClient.rematchCalls.count).toBe(1);
    act(() => result.current.actions.returnToSalon());
    expect(gameClient.returnToSalonCalls.count).toBe(1);
  });

  it('cellUpdate() forwards row/column/letter', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.cellUpdate(1, 2, 'A'));
    expect(gameClient.cellUpdateCalls).toEqual([{ row: 1, column: 2, letter: 'A' }]);
  });

  it('cellFocus() maps a {row,col} position into row/column/direction', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => result.current.actions.cellFocus({ row: 3, col: 4 }, 'across'));
    act(() => result.current.actions.cellFocus(null, null));
    expect(gameClient.cellFocusCalls).toEqual([
      { row: 3, column: 4, direction: 'across' },
      { row: null, column: null, direction: null },
    ]);
  });
});

describe('useLobbyConnection error + connection seams', () => {
  it('surfaces an unhandled error frame via the toast seam', () => {
    const gameClient = makeFakeGameClient();
    const showToast = vi.fn();
    renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
    act(() => {
      gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/not-owner', title: 'Opération réservée au propriétaire' });
    });
    expect(showToast).toHaveBeenCalledWith(
      expect.objectContaining({ text: 'Seul l’hôte peut faire ça.', tone: 'error' }),
    );
  });

  it.each([
    ['RACE', 'start', 'Il faut être au moins deux en ligne pour lancer la course.'],
    ['RACE', 'rematch', 'Il faut être au moins deux en ligne pour lancer la course.'],
    ['TOGETHER', 'start', 'Impossible de démarrer la partie. Réessaie.'],
    ['TOGETHER', 'rematch', 'Impossible de démarrer la partie. Réessaie.'],
    ['TOGETHER', 'returnToSalon', 'Une erreur est survenue. Réessaie.'],
  ] as const)('says a refused request in the words of a player: %s, %s', (mode, request, text) => {
    const gameClient = makeFakeGameClient();
    const showToast = vi.fn();
    const args = makeArgs(gameClient, { showToast });
    const { result } = renderHook(() => useLobbyConnection({ ...args, initialLobby: { ...args.initialLobby, mode } }));
    act(() => result.current.actions[request]());
    act(() => gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/invalid-state', title: 'État de salon invalide pour cette opération' }));
    expect(showToast).toHaveBeenCalledWith(expect.objectContaining({ text, tone: 'error' }));
  });

  it.each([
    ['invalid-argument', 'Une erreur est survenue. Réessaie.'],
    ['player-not-in-lobby', 'Une erreur est survenue. Réessaie.'],
    ['session-secret-mismatch', 'Ta place dans cette partie est dans un autre navigateur. Reviens avec celui-là.'],
  ])('never shows what the server wrote for developers: %s', (type, text) => {
    const gameClient = makeFakeGameClient();
    const showToast = vi.fn();
    renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
    act(() => gameClient.dispatch({ type: 'error', errorType: `https://bliss.example/errors/${type}`, title: 'Titre', detail: 'puzzleId doit être un UUID.' }));
    expect(showToast).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text, tone: 'error' }));
  });

  it('says nothing of a request the game overtook by starting, but does of the next one', () => {
    const gameClient = makeFakeGameClient();
    const showToast = vi.fn();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
    const refused = { type: 'error', errorType: 'https://bliss.example/errors/invalid-state', title: 'État' } as const;
    act(() => result.current.actions.rematch());
    act(() => gameClient.dispatch({ type: 'gameStarted', puzzle: { id: 'p2', cells: [] } as never, startedAt: '2026-05-02T15:31:00Z' as Instant }));
    act(() => gameClient.dispatch(refused));
    expect(showToast).not.toHaveBeenCalled();
    act(() => result.current.actions.returnToSalon());
    act(() => gameClient.dispatch(refused));
    expect(showToast).toHaveBeenCalledTimes(1);
  });

  it('learns on its return that the host left for good meanwhile, unless somebody took over since', async () => {
    const gameClient = makeFakeGameClient();
    const answers: ((lobby: Lobby) => void)[] = [];
    const readLobby = () => new Promise<Lobby>((resolve) => { answers.push(resolve); });
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { readLobby })));
    const back = () => { for (const state of ['reconnecting', 'connected'] as const) act(() => gameClient.dispatchConnectionState(state)); };
    expect(answers).toHaveLength(0);
    back();
    act(() => gameClient.dispatch({ type: 'ownershipChanged', lobbyId: '7gQ2xK9p', newOwnerSessionId: baseLobby.ownerSessionId, newOwnerUserId: null } as never));
    await act(async () => answers[0]!({ ...baseLobby, ownerless: true }));
    expect(result.current.view.lobby.ownerless).toBe(false);
    back();
    await act(async () => answers.at(-1)!({ ...baseLobby, ownerless: true }));
    expect(result.current.view.lobby.ownerless).toBe(true);
    back();
    await act(async () => answers.at(-1)!(baseLobby));
    expect(result.current.view.lobby.ownerless).toBe(false);
  });

  it.each([
    ['in the waiting room', baseLobby, 1],
    ['in the grid, which says it itself', { ...baseLobby, state: 'IN_PROGRESS', game: { startedAt: '2026-05-02T15:31:00Z', completedAt: null, puzzle: { id: 'p1', cells: [] }, entries: [], lockedPositions: [] } } as unknown as Lobby, 0],
  ])('tells once that the host left during the cut: %s', async (_where, initialLobby, times) => {
    const gameClient = makeFakeGameClient();
    const announce = vi.fn();
    const read = { ...initialLobby, ownerless: true };
    renderHook(() => useLobbyConnection(makeArgs(gameClient, { initialLobby, announce, readLobby: () => Promise.resolve(read) })));
    for (const state of ['reconnecting', 'connected', 'reconnecting', 'connected'] as const) await act(async () => gameClient.dispatchConnectionState(state));
    expect(announce.mock.calls.filter(([text]) => text === 'Cette partie n’a plus d’hôte')).toHaveLength(times);
  });

  it('sets pseudonymError on invalid-pseudonym and clears it via clearPseudonymError', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => {
      gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/invalid-pseudonym', title: 'Pseudonyme invalide', detail: 'Trop long' });
    });
    expect(result.current.pseudonymError).toBe('Ce pseudo n’est pas valide.');
    act(() => result.current.actions.clearPseudonymError());
    expect(result.current.pseudonymError).toBeNull();
  });

  it.each([
    ['wrong-code', 'needs-code'],
    ['session-secret-mismatch', 'other-browser'],
    ['protocol', 'failed'],
  ])('routes a pre-join %s error to onJoinDenied', (error, why) => {
    const gameClient = makeFakeGameClient();
    const onJoinDenied = vi.fn();
    const lobbyWithoutSelf: Lobby = {
      ...baseLobby,
      ownerSessionId: otherSessionId,
      players: [{ playerId: otherPlayerId, sessionId: otherSessionId, pseudonym: 'Autre' as Pseudonym, joinedAt: '2026-05-02T15:30:00Z' as Instant }],
    };
    renderHook(() => useLobbyConnection(makeArgs(gameClient, { onJoinDenied, initialLobby: lobbyWithoutSelf })));
    act(() => {
      gameClient.dispatch({ type: 'error', errorType: `https://bliss.example/errors/${error}`, title: 'Refusé', detail: 'Code invalide' });
    });
    expect(onJoinDenied).toHaveBeenCalledWith(why);
  });

  it('flags evicted (not joinDenied) on a post-join wrong-code rejoin denial', () => {
    const gameClient = makeFakeGameClient();
    const dismissToast = vi.fn();
    const onJoinDenied = vi.fn();
    const showToast = vi.fn();
    const args = makeArgs(gameClient, { dismissToast, onJoinDenied, showToast });
    const { result } = renderHook(() => useLobbyConnection(args));
    act(() => gameClient.dispatchConnectionState('connected'));
    expect(result.current.joinConfirmed).toBe(true);
    expect(result.current.evicted).toBe(false);
    // ADR-0018 §5 grace elapsed during an outage; the codeless rejoin is denied.
    act(() => {
      gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/wrong-code', title: 'Code de partie invalide', status: 403 });
    });
    expect(result.current.evicted).toBe(true);
    // Retry loop torn down; no misleading chrome — no bounce, no error toast, no lost-toast from the teardown disconnect.
    expect(gameClient.disconnectCalls.count).toBe(1);
    expect(dismissToast).toHaveBeenCalled();
    expect(onJoinDenied).not.toHaveBeenCalled();
    expect(showToast).not.toHaveBeenCalled();
  });

  describe('a seat gone (ADR-0029)', () => {
    const refusal = { type: 'error', errorType: 'https://bliss.example/errors/wrong-code', title: 'Refus' } as const;
    const sayGone = (gameClient: FakeGameClient) => {
      gameClient.dispatch({ type: 'seatGone' });
      gameClient.dispatch(refusal);
      gameClient.dispatchDrop();
    };
    const joined = () => {
      const gameClient = makeFakeGameClient();
      const [refreshIdentity, showToast] = [vi.fn(), vi.fn()];
      const args = makeArgs(gameClient, { refreshIdentity, showToast });
      const { result } = renderHook(() => useLobbyConnection(args));
      act(() => gameClient.dispatchConnectionState('connected'));
      return { gameClient, refreshIdentity, showToast, result };
    };

    it('lets the reconnection try once as whoever plays now, and says nothing meanwhile', () => {
      const { gameClient, refreshIdentity, showToast, result } = joined();
      act(() => sayGone(gameClient));
      expect(refreshIdentity).toHaveBeenCalledTimes(1);
      expect(result.current).toMatchObject({ removed: false, evicted: false });
      expect(gameClient.disconnectCalls.count).toBe(0);
      expect(showToast).not.toHaveBeenCalled();
    });

    it('gets the same chance each time, once it is back in the game', () => {
      const { gameClient, refreshIdentity, result } = joined();
      const back = () => {
        gameClient.dispatchConnectionState('connected');
        gameClient.dispatch({ type: 'lobbyState', ...baseLobby } as unknown as GameEvent);
      };
      for (let time = 1; time <= 3; time += 1) {
        act(() => sayGone(gameClient));
        expect(refreshIdentity).toHaveBeenCalledTimes(time);
        expect(result.current).toMatchObject({ removed: false, evicted: false });
        act(back);
      }
      act(() => sayGone(gameClient));
      act(() => gameClient.dispatch(refusal));
      expect(result.current.removed).toBe(true);
    });

    it.each([
      ['the return is refused', (gameClient: FakeGameClient) => gameClient.dispatch(refusal)],
      ['the seat goes again after the return', sayGone],
    ])('ends when %s', (_when, then) => {
      const { gameClient, result } = joined();
      act(() => sayGone(gameClient));
      act(() => then(gameClient));
      expect(result.current).toMatchObject({ removed: true, evicted: false });
      expect(gameClient.disconnectCalls.count).toBe(1);
    });
  });

  it('removes a player, and tells whether it could be asked', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    expect(result.current.actions.removePlayer(otherPlayerId)).toBe(true);
    expect(gameClient.removed).toEqual([otherPlayerId]);
    gameClient.removePlayer = () => { throw new Error('socket is not open'); };
    let asked = true;
    act(() => { asked = result.current.actions.removePlayer(otherPlayerId); });
    expect(asked).toBe(false);
  });

  it('flags evicted on a post-join lobby-full rejoin denial', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => gameClient.dispatchConnectionState('connected'));
    act(() => {
      gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/lobby-full', title: 'Salon complet', status: 409 });
    });
    expect(result.current.evicted).toBe(true);
    expect(result.current.full).toBe(false);
  });

  it('tracks the connectionState stream', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    expect(result.current.connectionState).toBe('connecting');
    act(() => gameClient.dispatchConnectionState('connected'));
    expect(result.current.connectionState).toBe('connected');
    act(() => gameClient.dispatchConnectionState('disconnected'));
    expect(result.current.connectionState).toBe('disconnected');
  });

  describe('what is said of a lost connection', () => {
    beforeEach(() => void vi.useFakeTimers());
    afterEach(() => void vi.useRealTimers());

    it.each(['WAITING', 'IN_PROGRESS'] as const)('says nothing of an absence of less than 5 s, nor of the return: %s', (state) => {
      const gameClient = makeFakeGameClient();
      const [showToast, announce] = [vi.fn(), vi.fn()];
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast, announce, initialLobby: { ...baseLobby, state } })));
      act(() => gameClient.dispatchConnectionState('connected'));
      for (let cut = 0; cut < 3; cut++) {
        act(() => gameClient.dispatchConnectionState('reconnecting'));
        act(() => void vi.advanceTimersByTime(4_900));
        act(() => gameClient.dispatchConnectionState('connected'));
      }
      act(() => void vi.advanceTimersByTime(60_000));
      expect(result.current.connectionNotice).toBeNull();
      expect(showToast).not.toHaveBeenCalled();
      expect(announce).not.toHaveBeenCalled();
    });

    it('shows ONE sticky toast per lost transition — not one per retry attempt', () => {
      const gameClient = makeFakeGameClient();
      const showToast = vi.fn();
      const announce = vi.fn();
      renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast, announce })));
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => void vi.advanceTimersByTime(4_999));
      expect(showToast).not.toHaveBeenCalled();
      act(() => void vi.advanceTimersByTime(1));
      expect(showToast).toHaveBeenCalledTimes(1);
      expect(showToast).toHaveBeenCalledWith({
        text: 'Connexion perdue — reconnexion en cours…',
        tone: 'info',
        duration: null,
      });
      // Toast owns its own aria-live region (Toast.tsx) — no separate announce() call.
      expect(announce).not.toHaveBeenCalled();
      // The retry loop cycles reconnecting → connecting → reconnecting… — no additional toast per attempt.
      act(() => gameClient.dispatchConnectionState('connecting'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => gameClient.dispatchConnectionState('connecting'));
      expect(showToast).toHaveBeenCalledTimes(1);
    });

    it('replaces the sticky toast with a brief « Connexion rétablie » on recovery', () => {
      const gameClient = makeFakeGameClient();
      const showToast = vi.fn();
      const announce = vi.fn();
      renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast, announce })));
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => gameClient.dispatchConnectionState('connecting'));
      act(() => void vi.advanceTimersByTime(5_000));
      act(() => gameClient.dispatchConnectionState('connected'));
      expect(showToast).toHaveBeenLastCalledWith({ text: 'Connexion rétablie', tone: 'info' });
      // Toast owns its own aria-live region (Toast.tsx) — no separate announce() call.
      expect(announce).not.toHaveBeenCalled();

      // A second outage re-arms the pair.
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => void vi.advanceTimersByTime(5_000));
      expect(showToast).toHaveBeenLastCalledWith({
        text: 'Connexion perdue — reconnexion en cours…',
        tone: 'info',
        duration: null,
      });
    });

    it('in a grid, tells the screen instead of raising a toast over the keys, and still announces it', () => {
      const gameClient = makeFakeGameClient();
      const showToast = vi.fn();
      const announce = vi.fn();
      const initialLobby: Lobby = { ...baseLobby, state: 'IN_PROGRESS' };
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast, announce, initialLobby })));
      act(() => gameClient.dispatchConnectionState('connected'));
      expect(result.current.connectionNotice).toBeNull();
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => gameClient.dispatchConnectionState('connecting'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      expect(result.current.connectionNotice).toBeNull();
      act(() => void vi.advanceTimersByTime(5_000));
      expect(result.current.connectionNotice).toBe('lost');
      expect(announce).toHaveBeenCalledExactlyOnceWith('Connexion perdue — reconnexion en cours…');
      act(() => gameClient.dispatchConnectionState('connected'));
      expect(result.current.connectionNotice).toBe('restored');
      expect(announce).toHaveBeenLastCalledWith('Connexion rétablie');
      act(() => void vi.advanceTimersByTime(3_000));
      expect(result.current.connectionNotice).toBeNull();
      expect(showToast).not.toHaveBeenCalled();
    });

    it.each(['start', 'rotateCode', 'rematch', 'returnToSalon', 'rename', 'setGridConfig', 'setMode'] as const)('says so at once when a button needs the connection, and leaves the button free: %s', (name) => {
      const gameClient = makeFakeGameClient();
      const closed = () => { throw new Error('WebSocketGameClient: socket is not open'); };
      Object.assign(gameClient, { startGame: closed, rotateCode: closed, rematch: closed, returnToSalon: closed, renameSelf: closed, setGridConfig: closed, setMode: closed });
      const showToast = vi.fn();
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
      act(() => gameClient.dispatchConnectionState('connected'));
      const press = () => act(() => (result.current.actions[name] as (...a: unknown[]) => void)(9, 9));
      press();
      press();
      expect(showToast).toHaveBeenCalledExactlyOnceWith({ text: 'Connexion perdue — reconnexion en cours…', tone: 'info', duration: null });
      expect([result.current.isStarting, result.current.isRotating]).toEqual([false, false]);
      // Back before the retry showed: no change of state, only the snapshot.
      act(() => gameClient.dispatch({ type: 'lobbyState', ...baseLobby } as unknown as GameEvent));
      expect(showToast).toHaveBeenLastCalledWith({ text: 'Connexion rétablie', tone: 'info' });
      expect(showToast).toHaveBeenCalledTimes(2);
    });

    it('frees the buttons whose request went with the connection, even back before anything showed', () => {
      const gameClient = makeFakeGameClient();
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => { result.current.actions.start(); result.current.actions.rotateCode(); });
      expect([result.current.isStarting, result.current.isRotating]).toEqual([true, true]);
      act(() => gameClient.dispatch({ type: 'lobbyState', ...baseLobby } as unknown as GameEvent));
      expect(result.current.isStarting).toBe(true);
      act(() => gameClient.dispatchDrop());
      expect([result.current.isStarting, result.current.isRotating]).toEqual([false, false]);
    });

    it.each([['WAITING', 'reconnecting', 1], ['WAITING', 'connected', 0], ['IN_PROGRESS', 'reconnecting', 0]] as const)('takes its lasting toast away with the screen: %s, %s', (state, last, times) => {
      const gameClient = makeFakeGameClient();
      const dismissToast = vi.fn();
      const args = makeArgs(gameClient, { dismissToast, initialLobby: { ...baseLobby, state } });
      const { unmount } = renderHook(() => useLobbyConnection(args));
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => void vi.advanceTimersByTime(5_000));
      act(() => gameClient.dispatchConnectionState(last));
      unmount();
      expect(dismissToast).toHaveBeenCalledTimes(times);
    });

    it('lets the player leave without a connection, and says nothing that would follow them home', () => {
      const gameClient = makeFakeGameClient();
      gameClient.leaveLobby = () => { throw new Error('WebSocketGameClient: socket is not open'); };
      const showToast = vi.fn();
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
      act(() => gameClient.dispatchConnectionState('connected'));
      expect(() => act(() => result.current.actions.leave())).not.toThrow();
      expect(showToast).not.toHaveBeenCalled();
    });

    it('does the same for who still plays a race that somebody else has won', () => {
      const gameClient = makeFakeGameClient();
      const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { initialLobby: { ...baseLobby, mode: 'RACE' } })));
      const mine = { playerId: baseLobby.players[0]!.playerId, pseudonym, seat: 0, percent: 40, rank: null, finishedAt: null, playing: true };
      const won = { ...mine, playerId: 'other' as PlayerId, rank: 1, finishedAt: '2026-05-02T15:35:00Z', playing: false };
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => gameClient.dispatch({ type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' }));
      act(() => gameClient.dispatch({ type: 'raceState', race: { standings: [mine, won], nextStartAt: null } }));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => void vi.advanceTimersByTime(5_000));
      expect(result.current.view.lobby.state).toBe('COMPLETED');
      expect(result.current.connectionNotice).toBe('lost');
    });

    it('treats a terminal disconnected like any other lost state — toast, no bounce seam', () => {
      const gameClient = makeFakeGameClient();
      const showToast = vi.fn();
      const onJoinDenied = vi.fn();
      renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast, onJoinDenied })));
      act(() => gameClient.dispatchConnectionState('connected'));
      act(() => gameClient.dispatchConnectionState('disconnected'));
      act(() => void vi.advanceTimersByTime(5_000));
      expect(showToast).toHaveBeenCalledWith({
        text: 'Connexion perdue — reconnexion en cours…',
        tone: 'info',
        duration: null,
      });
      expect(onJoinDenied).not.toHaveBeenCalled();
    });

    it('never toasts before the first successful connection', () => {
      const gameClient = makeFakeGameClient();
      const showToast = vi.fn();
      renderHook(() => useLobbyConnection(makeArgs(gameClient, { showToast })));
      act(() => gameClient.dispatchConnectionState('disconnected'));
      act(() => gameClient.dispatchConnectionState('reconnecting'));
      act(() => void vi.advanceTimersByTime(5_000));
      expect(showToast).not.toHaveBeenCalled();
    });
  });

  it('sends the mode, then names the grid of each letter in a race only', () => {
    const gameClient = makeFakeGameClient();
    const setMode = vi.spyOn(gameClient, 'setMode');
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    const started: GameEvent = { type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' };
    act(() => gameClient.dispatch(started));
    act(() => result.current.actions.cellUpdate(0, 0, 'A'));
    act(() => result.current.actions.setMode('RACE'));
    act(() => [{ type: 'lobbyState' as const, ...baseLobby, code: 'A2B3C4', mode: 'RACE' as const }, started].forEach(gameClient.dispatch));
    act(() => result.current.actions.cellUpdate(0, 0, 'A'));
    expect(setMode).toHaveBeenCalledWith('RACE');
    expect(gameClient.cellUpdateCalls.map((call) => call.puzzleId)).toEqual([undefined, 'p1']);
  });

  it.each(['RACE', 'TOGETHER'] as const)('names the race it gives up or ends, and no shared game: %s', (mode) => {
    const gameClient = makeFakeGameClient();
    const started: GameEvent = { type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' };
    const sent = { giveUp: vi.spyOn(gameClient, 'giveUp'), rematch: vi.spyOn(gameClient, 'rematch'), returnToSalon: vi.spyOn(gameClient, 'returnToSalon') };
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => [{ type: 'lobbyState' as const, ...baseLobby, code: 'A2B3C4', mode }, started].forEach(gameClient.dispatch));
    act(() => { result.current.actions.giveUp(); result.current.actions.rematch(); result.current.actions.returnToSalon(); });
    const id = mode === 'RACE' ? puzzle.id : undefined;
    expect(sent.giveUp.mock.calls).toEqual(id ? [[id]] : []);
    expect(sent.rematch).toHaveBeenCalledWith(id);
    expect(sent.returnToSalon).toHaveBeenCalledWith(id);
  });

  it.each(['RACE', 'TOGETHER'] as const)('a seated player asked for proof goes home from a race only: %s', (mode) => {
    const gameClient = makeFakeGameClient();
    const args = makeArgs(gameClient, { initialLobby: { ...baseLobby, mode } });
    const { result } = renderHook(() => useLobbyConnection(args));
    act(() => gameClient.dispatch({ type: 'error', errorType: 'https://bliss.example/errors/session-secret-mismatch', title: 'Refus', status: 403 }));
    expect(result.current.joinDenied).toBe(mode === 'RACE' ? 'other-browser' : null);
    expect(args.onJoinDenied).toHaveBeenCalledTimes(mode === 'RACE' ? 1 : 0);
    expect(args.showToast).toHaveBeenCalledTimes(mode === 'RACE' ? 0 : 1);
  });

  it('flags lobbyGone and stops the retry loop on a 404 protocol error frame', () => {
    const gameClient = makeFakeGameClient();
    const showToast = vi.fn();
    const dismissToast = vi.fn();
    const onJoinDenied = vi.fn();
    // Stable args: a fresh `getSession` per render would re-run the mount effect and skew the disconnect count below.
    const args = makeArgs(gameClient, { showToast, dismissToast, onJoinDenied });
    const { result } = renderHook(() => useLobbyConnection(args));
    act(() => gameClient.dispatchConnectionState('connected'));
    expect(result.current.lobbyGone).toBe(false);
    act(() => {
      gameClient.dispatch({
        type: 'error',
        errorType: 'https://bliss.example/errors/protocol',
        title: 'Salon introuvable',
        detail: "Aucun salon avec l'identifiant 7gQ2xK9p n'existe.",
        status: 404,
      });
    });
    expect(result.current.lobbyGone).toBe(true);
    // Voluntary disconnect kills the reconnect loop; the sticky toast goes.
    expect(gameClient.disconnectCalls.count).toBe(1);
    expect(dismissToast).toHaveBeenCalled();
    // Neither the generic error toast nor the join-denied bounce fires.
    expect(showToast).not.toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' }));
    expect(onJoinDenied).not.toHaveBeenCalled();
  });

  it('re-seeds initialEntries from the rejoin lobbyState replay (board resync)', () => {
    const gameClient = makeFakeGameClient();
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient)));
    act(() => gameClient.dispatchConnectionState('connected'));
    expect(result.current.initialEntries).toEqual([]);
    // Reconnect: the server replays the full snapshot on every WS rejoin (LobbyWebSocketRoute sends lobbyState per socket).
    act(() => gameClient.dispatchConnectionState('reconnecting'));
    act(() => gameClient.dispatchConnectionState('connected'));
    act(() => {
      gameClient.dispatch({
        type: 'lobbyState',
        players: baseLobby.players,
        ownerSessionId: sessionId,
        state: 'IN_PROGRESS',
        gridConfig: { width: 1, height: 1 },
        code: 'A2B3C4',
        game: {
          puzzle,
          startedAt: '2026-05-02T15:31:00Z' as Instant,
          completedAt: null,
          entries: [{ sessionId, row: 0, column: 0, letter: 'A' as Letter, writtenAt: '2026-05-02T15:32:00Z' as Instant }],
          presence: [],
          lockedPositions: [],
        },
      });
    });
    expect(result.current.initialEntries).toEqual([{ row: 0, column: 0, letter: 'A' }]);
  });

  it('announces a peer joining via the announce seam', () => {
    const gameClient = makeFakeGameClient();
    const announce = vi.fn();
    renderHook(() => useLobbyConnection(makeArgs(gameClient, { announce })));
    act(() => {
      gameClient.dispatch({ type: 'playerJoined', playerId: otherPlayerId, sessionId: otherSessionId, pseudonym: 'Joueur' as Pseudonym, joinedAt: '2026-05-02T15:30:05Z' as Instant });
    });
    expect(announce).toHaveBeenCalledWith('Joueur a rejoint la partie');
  });

  it('tells a presence subscriber who is away, at subscription and on each snapshot', () => {
    const gameClient = makeFakeGameClient();
    const seat = (id: SessionId) => ({ ...baseLobby.players[0]!, playerId: id as unknown as PlayerId, sessionId: id });
    const players = [seat(sessionId), seat(otherSessionId)];
    const here = (id: SessionId) => ({ sessionId: id, row: null, column: null, direction: null });
    const game = { puzzle, entries: [], lockedPositions: [], startedAt: '2026-05-02T15:31:00Z' as Instant, completedAt: null };
    const initialLobby: Lobby = { ...baseLobby, players, state: 'IN_PROGRESS', game: { ...game, presence: [here(sessionId)] } };
    const { result } = renderHook(() => useLobbyConnection(makeArgs(gameClient, { initialLobby })));
    const seen: GameEvent[] = [];
    act(() => { result.current.actions.subscribeToRemotePresence((event) => { seen.push(event); }); });
    expect(seen).toContainEqual({ type: 'connectionLost', sessionId: otherSessionId });

    seen.length = 0;
    act(() => {
      gameClient.dispatch({
        type: 'lobbyState', players, ownerSessionId: sessionId, state: 'IN_PROGRESS', gridConfig: baseLobby.gridConfig,
        code: 'A2B3C4', game: { ...game, presence: [here(sessionId), here(otherSessionId)] },
      });
    });
    expect(seen.map((event) => event.type)).toEqual(['lobbyState', 'presenceUpdated', 'presenceUpdated']);
  });
});
