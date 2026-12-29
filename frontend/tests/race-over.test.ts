import { describe, expect, it } from 'vitest';
import { isRaceOver, type PlayerId, type Pseudonym, type RaceStanding } from '@/domain/game';

const racer = (rest: Partial<RaceStanding>): RaceStanding =>
  ({ playerId: 'p' as unknown as PlayerId, pseudonym: 'Léa' as Pseudonym, seat: 0, percent: 40, rank: null, finishedAt: null, playing: false, ...rest });

describe('isRaceOver', () => {
  it.each([
    ['somebody won, others play', 'COMPLETED', [racer({ rank: 1 }), racer({ playing: true })], true],
    ['the winner has erased their account', 'COMPLETED', [racer({ playing: true })], true],
    ['nobody won, one still plays', 'IN_PROGRESS', [racer({ gaveUp: true }), racer({ playing: true })], false],
    ['nobody won, one gave up, one is away', 'IN_PROGRESS', [racer({ gaveUp: true }), racer({})], true],
  ] as const)('%s', (_, state, standings, over) => {
    expect(isRaceOver(state, { standings, nextStartAt: null })).toBe(over);
  });
});
