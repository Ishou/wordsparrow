import { describe, expect, it } from 'vitest';
import type { Instant, Player, PlayerId, PresenceEntry, Pseudonym, SessionId } from '@/domain/game';
import { presenceEvents } from '@/ui/components/lobby/presenceEvents';

const player = (id: string): Player => ({
  playerId: id as PlayerId,
  sessionId: id as SessionId,
  pseudonym: id as Pseudonym,
  joinedAt: '2026-05-02T15:30:00Z' as Instant,
});
const at = (id: string, row: number | null = null): PresenceEntry => ({
  sessionId: id as SessionId,
  row,
  column: row,
  direction: row === null ? null : 'across',
});
const me = 'me' as SessionId;

describe('presenceEvents', () => {
  it('tells the cursor of each connected player and who is away', () => {
    expect(presenceEvents([player('me'), player('ana'), player('tom')], [at('me'), at('ana', 2)], me)).toEqual([
      { type: 'presenceUpdated', sessionId: 'me', row: null, column: null, direction: null },
      { type: 'presenceUpdated', sessionId: 'ana', row: 2, column: 2, direction: 'across' },
      { type: 'connectionLost', sessionId: 'tom' },
    ]);
  });

  it('calls nobody away from a list the player is not in yet', () => {
    expect(presenceEvents([player('me'), player('tom')], [], me)).toEqual([]);
  });
});
