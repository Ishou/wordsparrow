import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@/application/game';
import type {
  GamePuzzle,
  Instant,
  Letter,
  Lobby,
  LobbyId,
  PlayerId,
  Pseudonym,
  RaceStanding,
  SessionId,
} from '@/domain/game';
import { type LobbyView, deriveDurationMs, isHostOf, mayStartRace, reduceLobby, withOwnTime } from '@/ui/components/lobby/lobbyView';

const ownerSessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const joinerSessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon fixtures: playerId equals sessionId (ADR-0066 (e)).
const ownerPlayerId = ownerSessionId as unknown as PlayerId;
const joinerPlayerId = joinerSessionId as unknown as PlayerId;

const baseLobby: Lobby = {
  ownerSessionId,
  players: [{ playerId: ownerPlayerId, sessionId: ownerSessionId, pseudonym: 'Hôte' as Pseudonym, joinedAt: '2026-05-02T15:30:00Z' as Instant }],
  state: 'WAITING',
  gridConfig: { width: 7, height: 7 },
  game: null,
  code: 'A2B3C4',
};

const baseView: LobbyView = { lobby: baseLobby, durationMs: null, modalDismissed: false };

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

describe('reduceLobby', () => {
  it('folds a representative event sequence (join → start → wordLocked → solved) into the expected LobbyView', () => {
    const sequence: GameEvent[] = [
      {
        type: 'playerJoined',
        playerId: joinerPlayerId,
        sessionId: joinerSessionId,
        pseudonym: 'Joueur' as Pseudonym,
        joinedAt: '2026-05-02T15:30:01Z' as Instant,
      },
      { type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant },
      { type: 'wordLocked', positions: [{ row: 0, column: 0 }], lockedBy: joinerPlayerId, lockedAt: '2026-05-02T15:31:05Z' as Instant },
      { type: 'gameSolved', durationMs: 42_000, finalEntries: [] },
    ];

    const result = sequence.reduce(reduceLobby, baseView);

    expect(result.lobby.players).toHaveLength(2);
    expect(result.lobby.state).toBe('COMPLETED');
    expect(result.lobby.game?.lockedPositions).toEqual([{ row: 0, column: 0, lockedBy: joinerPlayerId }]);
    expect(result.durationMs).toBe(42_000);
    expect(result.modalDismissed).toBe(false);
  });

  it('keeps the letters of the finished grid, and drops the old time when a new game starts', () => {
    const started: GameEvent = { type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant };
    const entry = { sessionId: ownerSessionId, row: 0, column: 0, letter: 'A' as Letter, writtenAt: '2026-05-02T15:31:05Z' as Instant };
    const solved = [started, { type: 'gameSolved', durationMs: 42_000, finalEntries: [entry] } satisfies GameEvent].reduce(reduceLobby, baseView);
    expect(solved.lobby.game?.entries).toEqual([entry]);
    expect(reduceLobby(solved, started).durationMs).toBeNull();
  });

  it('forgets who was away from the waiting room once the game starts', () => {
    const away = { ...baseLobby, players: baseLobby.players.map((player) => ({ ...player, absent: true })) };
    const started = reduceLobby({ ...baseView, lobby: away }, { type: 'gameStarted', puzzle, startedAt: '2026-05-02T15:31:00Z' as Instant });
    expect(started.lobby.players.map(({ absent }) => absent)).toEqual([undefined]);
  });

  it('keeps the grid it holds when a snapshot brings the same one, and takes another one', () => {
    const game = { puzzle, entries: [], lockedPositions: [], startedAt: '2026-05-02T15:31:00Z' as Instant, completedAt: null };
    const playing: LobbyView = { ...baseView, lobby: { ...baseLobby, state: 'IN_PROGRESS', game } };
    const entry = { sessionId: ownerSessionId, row: 0, column: 0, letter: 'A' as Letter, writtenAt: '2026-05-02T15:31:05Z' as Instant };
    const receive = (id: string) => reduceLobby(playing, { type: 'lobbyState', ...baseLobby, code: 'A2B3C4', state: 'IN_PROGRESS', game: { ...game, puzzle: { ...puzzle, id }, entries: [entry] } }).lobby.game;

    expect(receive(puzzle.id)?.puzzle).toBe(puzzle);
    expect(receive(puzzle.id)?.entries).toEqual([entry]);
    expect(receive('p2')?.puzzle.id).toBe('p2');
  });

  it('replaces the entire snapshot on lobbyState', () => {
    const result = reduceLobby(baseView, {
      type: 'lobbyState',
      players: [{ playerId: joinerPlayerId, sessionId: joinerSessionId, pseudonym: 'Seul' as Pseudonym, joinedAt: '2026-05-02T15:30:02Z' as Instant }],
      ownerSessionId: joinerSessionId,
      state: 'WAITING',
      gridConfig: { width: 9, height: 9 },
      code: 'ZZ9YY8',
      game: null,
    });

    expect(result.lobby.ownerSessionId).toBe(joinerSessionId);
    expect(result.lobby.gridConfig).toEqual({ width: 9, height: 9 });
    expect(result.lobby.code).toBe('ZZ9YY8');
  });

  it('keeps the code it has when a snapshot comes without one', () => {
    expect(reduceLobby(baseView, { type: 'lobbyState', ...baseLobby, code: undefined }).lobby.code).toBe('A2B3C4');
  });

  it('gives the game to whoever takes it over, seen live or on coming back', () => {
    const owner = (newOwnerSessionId: SessionId | null) => ({ type: 'ownershipChanged', lobbyId: '7gQ2xK9p', newOwnerSessionId, newOwnerUserId: newOwnerSessionId && 'u-1' }) as unknown as GameEvent;
    const snapshot = (ownerSessionId_: SessionId) => ({ type: 'lobbyState', ...baseLobby, ownerSessionId: ownerSessionId_ }) as unknown as GameEvent;
    const host = ({ lobby }: LobbyView) => isHostOf(lobby, joinerSessionId, 'u-1' as PlayerId);
    const left = reduceLobby(baseView, owner(null));
    expect(left.lobby).toMatchObject({ ownerless: true, ownerSessionId });
    expect(reduceLobby(left, snapshot(ownerSessionId)).lobby.ownerless).toBe(true);
    for (const taken of [reduceLobby(left, owner(joinerSessionId)), reduceLobby(left, snapshot(joinerSessionId))]) {
      expect(taken.lobby.ownerless ?? false).toBe(false);
      expect([host(left), host(taken)]).toEqual([false, true]);
      expect(host(reduceLobby(taken, owner(null)))).toBe(false);
    }
  });

  it('knows the host by their account, whichever device holds their seat', () => {
    const [phone, account] = ['s-phone' as SessionId, 'u-1' as PlayerId];
    const seated = { ...baseLobby, players: [...baseLobby.players, { playerId: account, sessionId: joinerSessionId, pseudonym: 'Léa' as Pseudonym, joinedAt: '' as Instant }] };
    const claimed = reduceLobby({ ...baseView, lobby: { ...seated, ownerless: true } }, { type: 'ownershipChanged', lobbyId: '7gQ2xK9p' as LobbyId, newOwnerSessionId: joinerSessionId, newOwnerUserId: account });
    const again = reduceLobby(claimed, { type: 'lobbyState', ...seated, ownerSessionId: joinerSessionId } as unknown as GameEvent);
    const fresh = reduceLobby(baseView, { type: 'lobbyState', ...seated, ownerSessionId: joinerSessionId } as unknown as GameEvent);
    for (const { lobby } of [claimed, again, fresh, reduceLobby(claimed, { type: 'playerLeft', playerId: account, sessionId: joinerSessionId })]) {
      expect(isHostOf(lobby, phone, account)).toBe(true);
      expect(isHostOf(lobby, phone, 'u-2' as PlayerId)).toBe(false);
      expect(isHostOf(lobby, joinerSessionId, joinerPlayerId)).toBe(false);
    }
    // The seat goes to whoever claims next, and so do the buttons.
    expect(isHostOf(reduceLobby(claimed, { type: 'lobbyState', ...seated } as unknown as GameEvent).lobby, phone, account)).toBe(false);
  });

  it('dedupes a repeated playerJoined for an existing sessionId', () => {
    const joined = reduceLobby(baseView, {
      type: 'playerJoined',
      playerId: joinerPlayerId,
      sessionId: joinerSessionId,
      pseudonym: 'Joueur' as Pseudonym,
      joinedAt: '2026-05-02T15:30:01Z' as Instant,
    });
    const again = reduceLobby(joined, {
      type: 'playerJoined',
      playerId: joinerPlayerId,
      sessionId: joinerSessionId,
      pseudonym: 'Joueur' as Pseudonym,
      joinedAt: '2026-05-02T15:30:01Z' as Instant,
    });
    expect(again).toBe(joined);
    expect(again.lobby.players).toHaveLength(2);
  });

  it('removes a player on playerLeft', () => {
    const joined = reduceLobby(baseView, {
      type: 'playerJoined',
      playerId: joinerPlayerId,
      sessionId: joinerSessionId,
      pseudonym: 'Joueur' as Pseudonym,
      joinedAt: '2026-05-02T15:30:01Z' as Instant,
    });
    const left = reduceLobby(joined, { type: 'playerLeft', playerId: joinerPlayerId, sessionId: joinerSessionId });
    expect(left.lobby.players.map((p) => p.sessionId)).toEqual([ownerSessionId]);
  });

  it('applies a rename to the matching player only', () => {
    const renamed = reduceLobby(baseView, {
      type: 'playerRenamed',
      playerId: ownerPlayerId,
      sessionId: ownerSessionId,
      newPseudonym: 'Nouveau' as Pseudonym,
    });
    expect(renamed.lobby.players[0]!.pseudonym).toBe('Nouveau');
  });

  it('dedupes wordLocked positions across re-broadcasts', () => {
    const started = reduceLobby(baseView, {
      type: 'gameStarted',
      puzzle,
      startedAt: '2026-05-02T15:31:00Z' as Instant,
    });
    const once = reduceLobby(started, {
      type: 'wordLocked',
      positions: [{ row: 0, column: 0 }, { row: 0, column: 1 }],
      lockedBy: ownerPlayerId,
      lockedAt: '2026-05-02T15:31:05Z' as Instant,
    });
    const twice = reduceLobby(once, {
      type: 'wordLocked',
      positions: [{ row: 0, column: 1 }],
      lockedBy: ownerPlayerId,
      lockedAt: '2026-05-02T15:31:06Z' as Instant,
    });
    expect(twice.lobby.game?.lockedPositions).toEqual([
      { row: 0, column: 0, lockedBy: ownerPlayerId },
      { row: 0, column: 1, lockedBy: ownerPlayerId },
    ]);
  });

  it('records lockedBy per wordLocked and keeps the FIRST finder on a crossing cell (ADR-0086)', () => {
    const started = reduceLobby(baseView, {
      type: 'gameStarted',
      puzzle,
      startedAt: '2026-05-02T15:31:00Z' as Instant,
    });
    // Owner locks POMME across, including the shared cell (0,0).
    const first = reduceLobby(started, {
      type: 'wordLocked',
      positions: [{ row: 0, column: 0 }],
      lockedBy: ownerPlayerId,
      lockedAt: '2026-05-02T15:31:05Z' as Instant,
    });
    // Joiner later locks PUIT down; the shared (0,0) is already locked and must NOT be re-attributed.
    const second = reduceLobby(first, {
      type: 'wordLocked',
      positions: [{ row: 0, column: 0 }, { row: 1, column: 0 }],
      lockedBy: joinerPlayerId,
      lockedAt: '2026-05-02T15:31:06Z' as Instant,
    });
    expect(second.lobby.game?.lockedPositions).toEqual([
      { row: 0, column: 0, lockedBy: ownerPlayerId },
      { row: 1, column: 0, lockedBy: joinerPlayerId },
    ]);
  });

  it('leaves the view untouched for overlay-only frames (cellUpdated)', () => {
    const result = reduceLobby(baseView, {
      type: 'cellUpdated',
      sessionId: ownerSessionId,
      row: 0,
      column: 0,
      letter: 'A' as never,
      writtenAt: '2026-05-02T15:31:02Z' as Instant,
    });
    expect(result).toBe(baseView);
  });
});

describe('deriveDurationMs', () => {
  it('keeps a live duration when one is already set', () => {
    expect(deriveDurationMs(1234, 'COMPLETED', null)).toBe(1234);
  });

  it('derives completedAt − startedAt for a reload-into-COMPLETED snapshot', () => {
    const game = {
      puzzle,
      entries: [],
      lockedPositions: [],
      startedAt: '2026-05-02T15:30:00Z' as Instant,
      completedAt: '2026-05-02T15:30:30Z' as Instant,
    };
    expect(deriveDurationMs(null, 'COMPLETED', game)).toBe(30_000);
  });

  it('returns null while still in progress', () => {
    expect(deriveDurationMs(null, 'IN_PROGRESS', null)).toBeNull();
  });
});

describe('a race', () => {
  const startedAt = '2026-05-02T15:31:00.000Z';
  const entry = { sessionId: ownerSessionId, row: 0, column: 0, letter: 'A' as Letter, writtenAt: startedAt };
  const lock = { row: 0, column: 0, lockedBy: ownerPlayerId };
  const playing: RaceStanding = { playerId: ownerPlayerId, pseudonym: 'X' as Pseudonym, seat: 0, percent: 40, rank: null, finishedAt: null, playing: true };
  const won = { ...playing, playerId: joinerPlayerId, percent: 100, rank: 1, finishedAt: '2026-05-02T15:35:00.000Z', playing: false };
  const solved: GameEvent = { type: 'gameSolved', durationMs: 300_000, finalEntries: [entry] };
  const raceState = (...standings: RaceStanding[]): GameEvent => ({ type: 'raceState', race: { standings, nextStartAt: null } });
  const started = (id = 'p1'): GameEvent => ({ type: 'gameStarted', puzzle: { ...puzzle, id }, startedAt });
  const snapshot = (id: string, entries = [entry], lockedPositions = [lock]): GameEvent => ({
    type: 'lobbyState', ...baseLobby, code: 'A2B3C4', mode: 'RACE', state: 'IN_PROGRESS',
    game: { puzzle: { ...puzzle, id }, entries, lockedPositions, startedAt, completedAt: null, race: { standings: [], nextStartAt: null } },
  });
  const inRace: LobbyView = { ...baseView, lobby: { ...baseLobby, mode: 'RACE' } };
  const fold = (...events: GameEvent[]) => events.reduce<LobbyView>((view, event) => reduceLobby(view, event, Date.parse(startedAt)), inRace);

  it('keeps my grid when the snapshot sent before joining holds none, and takes the one of the next race', () => {
    expect(fold(started(), snapshot('p1'), snapshot('p1', [], [])).lobby.game).toMatchObject({ entries: [entry], lockedPositions: [lock] });
    expect(fold(started(), snapshot('p1'), snapshot('p2', [], [])).lobby.game).toMatchObject({ entries: [], lockedPositions: [] });
  });

  it('is won at the first rank, without a time for me until I finish', () => {
    const view = fold(started(), raceState(playing), raceState(playing, won));
    expect(view.lobby).toMatchObject({ state: 'COMPLETED', game: { completedAt: won.finishedAt } });
    expect(withOwnTime(view, ownerPlayerId).durationMs).toBeNull();
    expect(reduceLobby(view, solved)).toMatchObject({ durationMs: 300_000, lobby: { game: { completedAt: won.finishedAt } } });
  });

  it('gives my own time after a reload, never the winner’s', () => {
    const { lobby } = fold(started(), raceState(won, { ...playing, rank: 2, finishedAt: '2026-05-02T15:36:00.000Z' }));
    const reloaded: LobbyView = { ...baseView, lobby, durationMs: deriveDurationMs(null, lobby.state, lobby.game) };
    expect(reloaded.durationMs).toBeNull();
    expect(withOwnTime(reloaded, ownerPlayerId).durationMs).toBe(300_000);
  });

  it('forgets the standings and my time when the next race starts, live or while I was away', () => {
    const next = fold(started(), solved, raceState(won), started('p2'));
    expect(next).toMatchObject({ durationMs: null, lobby: { state: 'IN_PROGRESS', mode: 'RACE' } });
    expect(next.lobby.game?.race).toBeUndefined();
    expect(fold(started(), solved, snapshot('p2')).durationMs).toBeNull();
  });

  it('measures this clock at a start, and never waits more than 3 s after a snapshot', () => {
    const at = (secondsBeforeStart: number, view = inRace) => reduceLobby(view, snapshot('p1'), Date.parse(startedAt) - secondsBeforeStart * 1_000).clockOffsetMs;
    expect(fold(started(), snapshot('p1')).clockOffsetMs).toBe(3_000);
    expect([at(-60), at(2), at(8)]).toEqual([0, 0, -5_000]);
    expect(at(8, { ...inRace, clockOffsetMs: 0 })).toBe(-5_000);
    expect(reduceLobby(baseView, started()).clockOffsetMs).toBeUndefined();
  });

  it('is not how a shared game reads a snapshot: it takes an empty grid, and keeps its time on another one', () => {
    const together = (event: GameEvent) => ({ ...event, mode: 'TOGETHER' }) as GameEvent;
    const shared = [started(), together(snapshot('p1')), solved].reduce<LobbyView>((view, event) => reduceLobby(view, event), baseView);
    expect(reduceLobby(shared, together(snapshot('p1', [], []))).lobby.game).toMatchObject({ entries: [], lockedPositions: [] });
    expect(reduceLobby(shared, together(snapshot('p2'))).durationMs).toBe(300_000);
  });
});

describe('mayStartRace', () => {
  const me = baseLobby.players[0]!;
  const friend = { ...me, playerId: joinerPlayerId, sessionId: joinerSessionId };

  it.each([
    ['a friend is there', [me, friend], true],
    ['nobody else has a seat', [me], false],
    ['the friend is away', [me, { ...friend, absent: true }], false],
    ['the first snapshot still says this player is away', [{ ...me, absent: true }, friend], true],
  ])('in the waiting room, when %s', (_, players, may) => {
    expect(mayStartRace(players, ownerPlayerId, undefined, new Map())).toBe(may);
  });
});
