import { useCallback, useEffect, useRef } from 'react';
import { NOOP_ANALYTICS, trackGroupGridFinished, trackGroupGridStarted, type AnalyticsPort } from '@/application/analytics';
import type { GameSession, Lobby, PlayerId, SessionId } from '@/domain/game';

export interface GroupGridAnalyticsOptions {
  readonly analytics?: AnalyticsPort;
  readonly lobby: Lobby;
  readonly durationMs: number | null;
  readonly sessionId: SessionId;
  readonly playerId: PlayerId;
}

/** Reports a shared grid's start then its finish, once each for this player (ADR-0131 §3); call the returned function on every letter written. */
export function useGroupGridAnalytics({ analytics = NOOP_ANALYTICS, lobby, durationMs, sessionId, playerId }: GroupGridAnalyticsOptions): (letter: string | null) => void {
  const { game, state } = lobby;
  // A rematch keeps the lobby; only the instant it started tells one game from the next, written with more or fewer decimals.
  const startedAt = game ? Date.parse(game.startedAt) : undefined;
  const played = useRef<number>(undefined);
  const seenLive = useRef<number>(undefined);
  const finished = useRef<number>(undefined);

  // The server remembers who wrote each letter, so a reload is not a new start.
  const heldMine = useCallback(
    (of: GameSession) => of.entries.some((entry) => entry.sessionId === sessionId) || (of.lockedPositions ?? []).some((cell) => cell.lockedBy === playerId),
    [sessionId, playerId],
  );

  useEffect(() => {
    if (state === 'IN_PROGRESS') seenLive.current = startedAt;
    if (state !== 'COMPLETED' || !game || seenLive.current !== startedAt || finished.current === startedAt) return;
    if (played.current !== startedAt && !heldMine(game)) return;
    finished.current = startedAt;
    trackGroupGridFinished(analytics, game.puzzle, Math.round((durationMs ?? 0) / 1000));
  }, [analytics, state, game, startedAt, durationMs, heldMine]);

  return useCallback(
    (letter) => {
      if (!letter || !game || played.current === startedAt) return;
      played.current = startedAt;
      if (!heldMine(game)) trackGroupGridStarted(analytics, game.puzzle);
    },
    [analytics, game, startedAt, heldMine],
  );
}
