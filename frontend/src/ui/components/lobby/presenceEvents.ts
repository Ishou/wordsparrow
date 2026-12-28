import type { GameEvent } from '@/application/game';
import type { Player, PresenceEntry, SessionId } from '@/domain/game';

/** A snapshot told as live events: a cursor per connected player, a lost connection per absent one. */
export function presenceEvents(
  players: ReadonlyArray<Player>,
  presence: ReadonlyArray<PresenceEntry>,
  self: SessionId,
): ReadonlyArray<GameEvent> {
  const connected = new Set(presence.map((entry) => entry.sessionId));
  // A list without the player themself was taken before they joined: it proves no absence.
  const absent = connected.has(self) ? players.filter((player) => !connected.has(player.sessionId)) : [];
  return [
    ...presence.map((entry): GameEvent => ({ type: 'presenceUpdated', ...entry })),
    ...absent.map((player): GameEvent => ({ type: 'connectionLost', sessionId: player.sessionId })),
  ];
}
