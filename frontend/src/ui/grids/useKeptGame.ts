import { useCallback, useEffect, useRef } from 'react';
import type { GameEvent, LobbyClient } from '@/application/game';
import { rememberGame, type HomeMemory } from '@/application/session/HomeMemory';
import type { Lobby, LobbyId, Player, PlayerId } from '@/domain/game';
import { standingOf } from '@/ui/components/lobby/lobbyView';
import { isOver } from './gamesModel';
import { dropGame, keepGame, playedAt } from './lastGames';

export interface KeptGameSources {
  readonly lobbyClient: LobbyClient;
  readonly homeMemory?: HomeMemory;
  readonly lobbyId: LobbyId;
  readonly lobby: Lobby;
  readonly players: readonly Player[];
  readonly currentPlayerId: PlayerId;
  readonly isHost: boolean;
  /** False until the player has a seat in it, and once they lost it. */
  readonly seated: boolean;
  readonly subscribe: (handler: (event: GameEvent) => void) => () => void;
}

/** While a game is played, its line on the home follows: going back finds it first, without asking the server. */
export function useKeptGame({ lobbyClient, homeMemory, lobbyId, lobby, players, currentPlayerId, isHost, seated, subscribe }: KeptGameSources): { readonly played: () => void; readonly left: () => void } {
  const gone = useRef(false);
  const { game, state } = lobby;
  const keep = useCallback((played: boolean) => {
    if (!seated || gone.current) return;
    if (!game || state === 'WAITING') {
      dropGame(lobbyClient, lobbyId);
      if (homeMemory) rememberGame(homeMemory, currentPlayerId, lobbyId, () => null);
      return;
    }
    const mine = standingOf(game.race, currentPlayerId);
    const line = {
      id: lobbyId, state, gridConfig: lobby.gridConfig, playerCount: players.length, connectedCount: players.length,
      progress: { solvedCells: game.lockedPositions?.length ?? 0, totalCells: game.puzzle.cells.filter(({ kind }) => kind === 'letter').length },
      players: players.map(({ playerId, pseudonym, seat }) => ({ pseudonym, self: playerId === currentPlayerId, ...(seat !== undefined && { seat }) })),
      ownerless: lobby.ownerless ?? false, owned: isHost,
      ...(lobby.mode === 'RACE' && { stillToFinish: mine ? mine.rank === null && !mine.gaveUp : state !== 'COMPLETED' }),
    };
    keepGame(lobbyClient, currentPlayerId, { ...line, code: lobby.code }, game.startedAt, played);
    if (homeMemory) rememberGame(homeMemory, currentPlayerId, lobbyId, (list) => (isOver(line) ? null : { ...line, lastActivityAt: playedAt(list, lobbyId, game.startedAt, played) }));
  }, [lobbyClient, homeMemory, lobbyId, lobby, players, currentPlayerId, isHost, seated, game, state]);
  const latest = useRef(keep);
  useEffect(() => {
    latest.current = keep;
    keep(false);
  }, [keep]);
  useEffect(() => subscribe((event) => { if (event.type === 'cellUpdated') latest.current(true); }), [subscribe]);
  const played = useCallback(() => latest.current(true), []);
  const left = useCallback(() => {
    gone.current = true;
    dropGame(lobbyClient, lobbyId);
  }, [lobbyClient, lobbyId]);
  return { played, left };
}
