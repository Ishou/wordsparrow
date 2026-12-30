import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { LobbySummary } from '@/application/game';
import { Crowd } from '@/ui/resume/Crowd';
import { crowdPlaces } from '@/ui/resume/crowdPlaces';

const EVERY = [1, 2, 3, 4, 5, 6, 7, 8];
const NAMES = ['Mésange', 'Léa', 'Tom', 'Ana', 'Noé', 'Zoé', 'Max', 'Paul'];
const game = (count: number): LobbySummary => ({ playerCount: count, players: NAMES.slice(0, count).map((pseudonym, i) => ({ pseudonym, self: i === 0 })) }) as unknown as LobbySummary;

describe('crowdPlaces', () => {
  it.each(EVERY)('gives each of %d players a place of their own, inside the square', (count) => {
    const { side, places } = crowdPlaces(count);
    expect(places).toHaveLength(count);
    for (const { x, y } of places) {
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.max(x, y) + side).toBeLessThanOrEqual(1.0001);
    }
    // Neighbours may touch and hardly overlap: a face hidden by another is a player who is not counted.
    for (const [i, a] of places.entries()) for (const b of places.slice(i + 1)) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(side * 0.85);
  });
});

describe('Crowd', () => {
  it.each(EVERY)('shows the face of each of %d players', (count) => {
    const { container } = render(<Crowd game={game(count)} size={48} />);
    expect(container.textContent).toBe(NAMES.slice(0, count).map((name) => name[0]).join(''));
  });

  it('keeps the colour of a seat, and puts the player first', () => {
    const seats = [{ pseudonym: 'Léa', self: false, seat: 5 }, { pseudonym: 'Mésange', self: true, seat: 2 }];
    const { container } = render(<Crowd game={{ ...game(2), players: seats }} size={48} />);
    expect(container.textContent).toBe('ML');
    expect(container.innerHTML).toMatch(/seat2.*seat5/);
  });

  it('does not make up faces when the server names nobody', () => {
    const { container } = render(<Crowd game={{ ...game(3), players: undefined }} size={48} />);
    expect(container.textContent).toBe('');
    expect(container.querySelector('svg')).not.toBeNull();
  });
});
