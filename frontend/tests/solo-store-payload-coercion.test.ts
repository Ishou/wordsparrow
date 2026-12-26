import { describe, expect, it } from 'vitest';
import { coerceSoloStorePayload } from '@/application/progress/SoloStorePayload';

describe('coerceSoloStorePayload — elapsedSeconds (backward-compatible)', () => {
  it('defaults to 0 when the field is missing (old blobs)', () => {
    expect(
      coerceSoloStorePayload({ entries: [], lockedCells: [], hintsUsed: 0 }).elapsedSeconds,
    ).toBe(0);
  });

  it('preserves a valid finite non-negative number', () => {
    expect(coerceSoloStorePayload({ elapsedSeconds: 240 }).elapsedSeconds).toBe(240);
  });

  it('coerces a negative value to 0', () => {
    expect(coerceSoloStorePayload({ elapsedSeconds: -7 }).elapsedSeconds).toBe(0);
  });

  it('coerces NaN / non-finite to 0', () => {
    expect(coerceSoloStorePayload({ elapsedSeconds: Number.NaN }).elapsedSeconds).toBe(0);
    expect(coerceSoloStorePayload({ elapsedSeconds: Infinity }).elapsedSeconds).toBe(0);
  });

  it('coerces a non-number to 0', () => {
    expect(coerceSoloStorePayload({ elapsedSeconds: '60' }).elapsedSeconds).toBe(0);
  });
});

describe('coerceSoloStorePayload — times, erasures and restarts (ADR-0126)', () => {
  it('keeps them, and leaves them out of blobs that have none', () => {
    const blob = {
      entries: [{ r: 0, c: 0, l: 'A', t: 5 }],
      lockedCells: [],
      hintsUsed: 0,
      elapsedSeconds: 0,
      erased: [{ r: 1, c: 0, t: 6 }],
      restartedAt: 4,
    };
    expect(coerceSoloStorePayload(blob)).toEqual(blob);
    expect(Object.keys(coerceSoloStorePayload({ entries: [] })).sort()).toEqual([
      'elapsedSeconds',
      'entries',
      'hintsUsed',
      'lockedCells',
    ]);
  });

  it('drops malformed ones', () => {
    const blob = coerceSoloStorePayload({ entries: [{ r: 0, c: 0, l: 'A', t: 'x' }], erased: [{ r: 1 }, null], restartedAt: -1 });
    expect(blob).toEqual({ entries: [{ r: 0, c: 0, l: 'A' }], lockedCells: [], hintsUsed: 0, elapsedSeconds: 0 });
  });
});
