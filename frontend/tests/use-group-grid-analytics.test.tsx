import { act, renderHook } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { GameEvent } from '@/application/game';
import type { GamePuzzle, Lobby, PlayerId, SessionId } from '@/domain/game';
import { reduceLobby, type LobbyView } from '@/ui/components/lobby/lobbyView';
import { useGroupGridAnalytics } from '@/ui/v2/multiplayer/useGroupGridAnalytics';

const ME = 'me' as SessionId;
const FRIEND = 'friend' as SessionId;
const FIRST = '2026-12-01T10:00:00Z';
const REMATCH = '2026-12-01T10:10:00Z';
const puzzle = { id: 'p1', width: 7, height: 9, cells: [], clues: [] } as unknown as GamePuzzle;

const letterOf = (sessionId: SessionId) => ({ row: 0, column: 0, letter: 'A', sessionId, writtenAt: FIRST });
const lobby = (state: Lobby['state'], entries: unknown[] = [], startedAt = FIRST) =>
  ({ players: [], ownerSessionId: ME, state, gridConfig: { width: 7, height: 9 }, game: state === 'WAITING' ? null : { puzzle, entries, lockedPositions: [], startedAt, completedAt: state === 'COMPLETED' ? '2026-12-01T10:04:12Z' : null } }) as unknown as Lobby;

const started = (startedAt = FIRST) => ({ type: 'gameStarted', puzzle, startedAt }) as unknown as GameEvent;
const solved = { type: 'gameSolved', durationMs: 252_000, finalEntries: [letterOf(FRIEND)] } as unknown as GameEvent;
const snapshot = (of: Lobby) => ({ type: 'lobbyState', ...of }) as unknown as GameEvent;

/** One load of the page, on the lobby the server gives. */
function open(initial: Lobby) {
  const trackEvent = vi.fn();
  const analytics = { trackEvent };
  const { result } = renderHook(() => {
    const [view, setView] = useState<LobbyView>({ lobby: initial, durationMs: null, modalDismissed: false });
    const write = useGroupGridAnalytics({ analytics, lobby: view.lobby, durationMs: view.durationMs, sessionId: ME, playerId: 'me' as PlayerId });
    return { write, receive: (event: GameEvent) => setView((now) => reduceLobby(now, event)) };
  }, { wrapper: StrictMode });
  return {
    write: (letter: string | null = 'A') => act(() => result.current.write(letter)),
    receive: (event: GameEvent) => act(() => result.current.receive(event)),
    events: () => trackEvent.mock.calls.map(([, action, name, value]) => [action, name, value]),
  };
}

const START = ['grid_started:v1', 'gridSize=7x9;mode=group', undefined];
const FINISH = ['grid_finished:v1', 'gridSize=7x9;mode=group', 252];

describe('useGroupGridAnalytics', () => {
  it('counts a start on the first letter, then the finish, once each', () => {
    const page = open(lobby('WAITING'));
    page.receive(started());
    expect(page.events()).toEqual([]);
    page.write(null);
    expect(page.events()).toEqual([]);
    page.write();
    page.write();
    page.receive(solved);
    page.receive(snapshot(lobby('COMPLETED', [letterOf(ME)])));
    expect(page.events()).toEqual([START, FINISH]);
  });

  it('does not count again after a reconnection', () => {
    const page = open(lobby('IN_PROGRESS'));
    page.write();
    page.receive(snapshot(lobby('IN_PROGRESS', [], '2026-12-01T10:00:00.000Z')));
    page.write();
    expect(page.events()).toEqual([START]);
    page.receive(snapshot(lobby('COMPLETED', [letterOf(ME)], '2026-12-01T10:00:00.000Z')));
    expect(page.events()).toEqual([START, FINISH]);
  });

  it('does not count the start again after a reload, but still counts the finish', () => {
    const page = open(lobby('IN_PROGRESS', [letterOf(ME)]));
    page.write();
    page.receive(solved);
    expect(page.events()).toEqual([FINISH]);
  });

  it('counts nothing on a page opened once the grid is finished', () => {
    const page = open(lobby('COMPLETED', [letterOf(ME)]));
    page.receive(snapshot(lobby('COMPLETED', [letterOf(ME)])));
    expect(page.events()).toEqual([]);
  });

  it('counts a grid the friend began, on my own first letter', () => {
    const page = open(lobby('IN_PROGRESS', [letterOf(FRIEND)]));
    page.write();
    expect(page.events()).toEqual([START]);
  });

  it('counts nothing for someone who only watched', () => {
    const page = open(lobby('IN_PROGRESS', [letterOf(FRIEND)]));
    page.receive(solved);
    expect(page.events()).toEqual([]);
  });

  it('counts a rematch only when the player writes in it, and the first game never twice', () => {
    const page = open(lobby('IN_PROGRESS'));
    page.write();
    page.receive(solved);
    page.receive(started(REMATCH));
    expect(page.events()).toEqual([START, FINISH]);
    page.write();
    page.receive(solved);
    expect(page.events()).toEqual([START, FINISH, START, FINISH]);
  });
});

describe('useGroupGridAnalytics in a race', () => {
  const RACE_START = ['grid_started:v1', 'gridSize=7x9;mode=race', undefined];
  const RACE_FINISH = ['grid_finished:v1', 'gridSize=7x9;mode=race', 252];
  const standing = (playerId: string, rank: number | null, more = {}) => ({ playerId, pseudonym: playerId, seat: 0, percent: 40, rank, finishedAt: rank === null ? null : REMATCH, playing: rank === null, ...more });
  const race = (state: Lobby['state'], mine: number | null, entries: unknown[] = [], more = {}) => {
    const { game, ...rest } = lobby(state, entries);
    return { ...rest, mode: 'RACE', game: { ...game, race: { standings: [standing('friend', state === 'COMPLETED' && mine !== 1 ? 1 : null), standing('me', mine, more)], nextStartAt: null } } } as unknown as Lobby;
  };
  const ranks = (of: Lobby) => ({ type: 'raceState', race: of.game!.race }) as unknown as GameEvent;

  it('counts my start, then my own finish only', () => {
    const page = open(race('IN_PROGRESS', null));
    page.write();
    page.receive(ranks(race('COMPLETED', null)));
    expect(page.events()).toEqual([RACE_START]);
    page.receive(solved);
    page.receive(ranks(race('COMPLETED', 2)));
    page.receive(snapshot(race('COMPLETED', 2, [letterOf(ME)])));
    expect(page.events()).toEqual([RACE_START, RACE_FINISH]);
  });

  it('counts one start for a player who goes on from another device', () => {
    const page = open(race('IN_PROGRESS', null, [letterOf('my-phone' as SessionId)]));
    page.write();
    expect(page.events()).toEqual([]);
    page.receive(solved);
    page.receive(ranks(race('COMPLETED', 1)));
    expect(page.events()).toEqual([RACE_FINISH]);
  });

  it('counts no finish for who gives up, whatever happens to the race then', () => {
    const page = open(race('IN_PROGRESS', null));
    page.write();
    const gaveUp = { gaveUp: true, playing: false };
    page.receive(ranks(race('IN_PROGRESS', null, [], gaveUp)));
    page.receive(ranks(race('COMPLETED', null, [], gaveUp)));
    page.receive(snapshot(race('COMPLETED', null, [letterOf(ME)], gaveUp)));
    expect(page.events()).toEqual([RACE_START]);
  });

  it('counts the next race anew', () => {
    const page = open(race('COMPLETED', 1, [letterOf(ME)]));
    page.receive(started(REMATCH));
    page.write();
    expect(page.events()).toEqual([RACE_START]);
  });
});
