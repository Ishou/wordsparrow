import { useEffect, useState } from 'react';
import type {
  GameEvent,
  PresenceUpdatedEvent,
  Unsubscribe,
} from '@/application/game';
import type { SessionId } from '@/domain/game';
import type { Position } from '@/domain';

interface RemotePresenceState {
  readonly sessionId: SessionId;
  readonly position: Position;
  readonly direction: 'across' | 'down';
}

// Subscribe-style registrar handed by the lobby route.
type SubscribeFn = (handler: (event: GameEvent) => void) => Unsubscribe;

// React hook: subscribes to `presenceUpdated` events, drops the local
// player's own frames, and returns the arrival-ordered list of remote
// presences.
export function useRemotePresences(
  subscribe: SubscribeFn | undefined,
  currentSessionId: SessionId | undefined,
): readonly RemotePresenceState[] {
  const [presences, setPresences] = useState<readonly RemotePresenceState[]>(
    [],
  );
  useEffect(() => {
    if (!subscribe) return;
    const unsubscribe = subscribe((event) => {
      if (event.type !== 'presenceUpdated') return;
      if (currentSessionId !== undefined && event.sessionId === currentSessionId) {
        return;
      }
      applyPresenceUpdate(event, setPresences);
    });
    return unsubscribe;
  }, [subscribe, currentSessionId]);
  return presences;
}

// Reducer for incoming `presenceUpdated` frames. Splits out so the
// overlap dedupe logic stays unit-testable.
function applyPresenceUpdate(
  event: PresenceUpdatedEvent,
  setPresences: React.Dispatch<
    React.SetStateAction<readonly RemotePresenceState[]>
  >,
): void {
  setPresences((current) => {
    const next: RemotePresenceState[] = [];
    let replaced = false;
    for (const p of current) {
      if (p.sessionId === event.sessionId) {
        replaced = true;
        if (
          event.row !== null &&
          event.column !== null &&
          event.direction !== null
        ) {
          next.push({
            sessionId: event.sessionId,
            position: { row: event.row, col: event.column },
            direction: event.direction,
          });
        }
      } else {
        next.push(p);
      }
    }
    if (
      !replaced &&
      event.row !== null &&
      event.column !== null &&
      event.direction !== null
    ) {
      next.push({
        sessionId: event.sessionId,
        position: { row: event.row, col: event.column },
        direction: event.direction,
      });
    }
    return next;
  });
}
