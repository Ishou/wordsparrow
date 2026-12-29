import { describe, expect, it } from 'vitest';
import type { GameEvent } from '@/application/game';
import type {
  GamePuzzle,
  Instant,
  Letter,
  Lobby,
  PlayerId,
  Pseudonym,
  SessionId,
} from '@/domain/game';
import { type LobbyView, deriveDurationMs, reduceLobby } from '@/ui/components/lobby/lobbyView';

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
