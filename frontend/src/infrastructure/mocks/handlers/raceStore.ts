// The race side of the preview lobby (ADR-0133): pure steps over the stored lobby, tree-shaken like the rest of `mocks/`.

import type { components } from '@/infrastructure/api/game/types';
import { buildGameSession, type Lobby } from './lobbyStore';

type RaceStanding = components['schemas']['RaceStanding'];

const START_MS = 3_000;
const NEXT_RACE_MS = 10_000;
const RACER_NAMES = ['Lucie', 'Samir', 'Jeanne', 'Tom', 'Nadia', 'Paul'];

const inMs = (delay: number): string => new Date(Date.now() + delay).toISOString();

export const standingIn = (lobby: Lobby, playerId: string): RaceStanding | undefined =>
  lobby.game?.race?.standings.find((standing) => standing.playerId === playerId);

/** More friends in the waiting room, for a race of up to eight. */
export function withRacers(lobby: Lobby, count: number): Lobby {
  const friends = RACER_NAMES.slice(0, count).map((pseudonym, i) => {
    const id = `0190e3a4-7a2c-7c9e-8f1a-00000000000${i}`;
    return { playerId: id, sessionId: id, pseudonym, joinedAt: inMs(0) };
  });
  return { ...lobby, players: [...lobby.players, ...friends] };
}

export function withoutPlayer(lobby: Lobby, gone: string): Lobby {
  const others = <T extends { readonly playerId: string }>(all: readonly T[]): T[] => all.filter(({ playerId }) => playerId !== gone);
  const { game } = lobby;
  return { ...lobby, players: others(lobby.players), game: game?.race ? { ...game, race: { ...game.race, standings: others(game.race.standings) } } : game };
}

/** What a connection that has not joined may read of a race. */
export function withoutLetters(lobby: Lobby): Lobby {
  if (lobby.mode !== 'RACE' || !lobby.game) return lobby;
  return { ...lobby, game: { ...lobby.game, entries: [], lockedPositions: [] } };
}

export function startRace(lobby: Lobby): Lobby {
  const session = buildGameSession();
  const standings = lobby.players.map(({ playerId, pseudonym, seat }, i): RaceStanding =>
    ({ playerId, pseudonym, seat: seat ?? i, percent: 0, rank: null, finishedAt: null, playing: true }));
  session.puzzle.id = crypto.randomUUID();
  return { ...lobby, state: 'IN_PROGRESS', game: { ...session, startedAt: inMs(START_MS), race: { standings, nextStartAt: null } } };
}

const nextStart = (standings: readonly RaceStanding[]): string | null => (standings.some(({ playing }) => playing) ? null : inMs(NEXT_RACE_MS));

export function giveUpRace(lobby: Lobby, playerId: string): Lobby {
  if (!lobby.game?.race || !standingIn(lobby, playerId)?.playing) return lobby;
  const standings = lobby.game.race.standings.map((s) => (s.playerId === playerId ? { ...s, playing: false, gaveUp: true } : s));
  return { ...lobby, game: { ...lobby.game, race: { standings, nextStartAt: nextStart(standings) } } };
}

/** May the host end this game? In a race, at any time by naming it; once it is over, the name may be missing. */
export function mayEnd({ mode, state, game }: Lobby, puzzleId?: string): boolean {
  if (mode !== 'RACE' || !game) return state === 'COMPLETED';
  return puzzleId === undefined ? state === 'COMPLETED' : puzzleId === game.puzzle.id;
}

/** Moves the racers still playing; one who reaches 100 takes the next rank, and the last one starts the countdown. */
export function advanceRace(lobby: Lobby, percentOf: (standing: RaceStanding, index: number) => number): Lobby {
  const race = lobby.game?.race;
  if (!lobby.game || !race) return lobby;
  const at = inMs(0);
  let given = Math.max(0, ...race.standings.map(({ rank }) => rank ?? 0));
  const standings = race.standings.map((standing, i): RaceStanding => {
    if (!standing.playing) return standing;
    const percent = Math.min(100, percentOf(standing, i));
    return { ...standing, percent, ...(percent === 100 ? { rank: ++given, finishedAt: at, playing: false } : {}) };
  });
  const completedAt = lobby.game.completedAt ?? (given > 0 ? at : null);
  return { ...lobby, state: given > 0 ? 'COMPLETED' : lobby.state, game: { ...lobby.game, completedAt, race: { standings, nextStartAt: race.nextStartAt ?? nextStart(standings) } } };
}
