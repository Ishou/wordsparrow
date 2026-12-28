import { expect, it } from 'vitest';
import { seatOf, type Player } from '@/domain/game';

const player = (pseudonym: string, seat?: number) => ({ playerId: pseudonym, sessionId: pseudonym, pseudonym, joinedAt: '2026-05-02T15:30:00Z', seat }) as unknown as Player;

it('keeps the seat the server gave when another player has left', () => {
  const chloe = player('Chloe', 2);
  expect(seatOf([player('Alice', 0), chloe], chloe)).toBe(2);
});

it('falls back to the position in the list with a server that sends no seat', () => {
  const bob = player('Bob');
  expect(seatOf([player('Alice'), bob], bob)).toBe(1);
});

it('gives the first seat to a player who is not in the list', () => {
  expect(seatOf([player('Alice'), player('Bob')], player('Chloe'))).toBe(0);
});
