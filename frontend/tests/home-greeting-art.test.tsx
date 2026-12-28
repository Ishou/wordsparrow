import { describe, expect, it } from 'vitest';
import { bucketForHour, type DayBucket } from '@/domain/session/dayBucket';
import { greetingForBucket, moonPhase } from '@/ui/home/HomeGreetingArt';

describe('bucketForHour', () => {
  const cases: ReadonlyArray<readonly [number, DayBucket]> = [
    [0, 'nuit'],
    [4, 'nuit'],
    [5, 'matin'],
    [11, 'matin'],
    [12, 'apresMidi'],
    [17, 'apresMidi'],
    [18, 'soir'],
    [21, 'soir'],
    [22, 'nuit'],
    [23, 'nuit'],
  ];
  it.each(cases)('maps hour %i to %s', (hour, bucket) => {
    expect(bucketForHour(hour)).toBe(bucket);
  });
});

describe('greetingForBucket', () => {
  it('uses tutoiement and carries no emoji in the heading', () => {
    for (const bucket of ['matin', 'apresMidi', 'soir', 'nuit'] as const) {
      const hi = greetingForBucket(bucket);
      // No emoji in the accessible name (the illustration is decorative).
      expect(/\p{Extended_Pictographic}/u.test(hi)).toBe(false);
      expect(/\bvous\b/i.test(hi)).toBe(false);
    }
  });

  it('unifies late night as "Encore debout ?"', () => {
    expect(greetingForBucket('nuit')).toBe('Encore debout ?');
  });
});

describe('moonPhase', () => {
  it('is deterministic and in [0,1)', () => {
    const d = new Date(Date.UTC(2026, 5, 26, 12, 0, 0));
    const p = moonPhase(d);
    expect(p).toBe(moonPhase(d));
    expect(p).toBeGreaterThanOrEqual(0);
    expect(p).toBeLessThan(1);
  });

  it('is near new at the known reference epoch', () => {
    expect(moonPhase(new Date(Date.UTC(2000, 0, 6, 18, 14)))).toBeCloseTo(0, 5);
  });
});
