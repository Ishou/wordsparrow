import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { Instant, Player, PlayerId, Pseudonym, SessionId } from '@/domain/game';
import { PlayerStrip } from '@/ui/v2/multiplayer/PlayerStrip';
import { forgetAnimations, recordAnimations } from './fixtures/animations';

const a = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const b = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
// Anon: playerId equals sessionId (ADR-0066 (e)).
const pa = a as unknown as PlayerId;
const pb = b as unknown as PlayerId;
const players: ReadonlyArray<Player> = [
  { playerId: pa, sessionId: a, pseudonym: 'Alex' as Pseudonym, joinedAt: '2026-06-27T15:30:00Z' as Instant },
  { playerId: pb, sessionId: b, pseudonym: 'Sam' as Pseudonym, joinedAt: '2026-06-27T15:31:00Z' as Instant },
];
const empty = new Set<SessionId>();

function renderStrip(scores?: ReadonlyMap<PlayerId, number>) {
  return render(
    <PlayerStrip
      players={players}
      currentPlayerId={pa}
      typingSessionIds={empty}
      idleSessionIds={empty}
      disconnectingSessionIds={empty}
      scoresByPlayerId={scores}
    />,
  );
}

describe('PlayerStrip score', () => {
  it('renders each player validated-letter count', () => {
    renderStrip(new Map([[pa, 12], [pb, 5]]));
    expect(screen.getByLabelText('Alex : 12 lettres validées')).toBeTruthy();
    expect(screen.getByLabelText('Sam : 5 lettres validées')).toBeTruthy();
  });

  it('shows 0 for a player absent from the score map', () => {
    renderStrip(new Map([[pa, 3]]));
    expect(screen.getByLabelText('Sam : 0 lettre validée')).toBeTruthy();
  });

  it('defaults every score to 0 when no map is provided', () => {
    renderStrip(undefined);
    expect(screen.getByLabelText('Alex : 0 lettre validée')).toBeTruthy();
  });

  it('marks the score that has just gone up, and no other', () => {
    const played = recordAnimations();
    try {
      const strip = (score: number) => <PlayerStrip players={players} currentPlayerId={pa} typingSessionIds={empty} idleSessionIds={empty} disconnectingSessionIds={empty} scoresByPlayerId={new Map([[pa, 12], [pb, score]])} />;
      const { rerender } = render(strip(5));
      expect(played).toEqual([]);
      rerender(strip(9));
      expect(played.map(({ element }) => element.textContent)).toEqual(['9']);
    } finally {
      forgetAnimations();
    }
  });

  it('does not reorder chips by score', () => {
    renderStrip(new Map([[pa, 1], [pb, 99]]));
    const items = screen.getAllByRole('listitem');
    expect(items[0].textContent).toContain('Toi');
    expect(items[1].textContent).toContain('Sam');
  });

  it('still names every player when there are too many for their names to show on a phone', () => {
    const crowd = Array.from({ length: 8 }, (_, i) => ({ ...players[0]!, playerId: `${pa}${i}` as PlayerId, sessionId: `${a}${i}` as SessionId, pseudonym: `Joueur ${i}` as Pseudonym }));
    render(<PlayerStrip players={crowd} currentPlayerId={crowd[0]!.playerId} typingSessionIds={empty} idleSessionIds={empty} disconnectingSessionIds={empty} />);
    expect(screen.getAllByRole('listitem').map((li) => li.textContent?.replace(/\d$/, ''))).toEqual(['JToi', ...crowd.slice(1).map((p) => `J${p.pseudonym}`)]);
  });
});
