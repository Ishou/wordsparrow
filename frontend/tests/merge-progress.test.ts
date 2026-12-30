import { describe, expect, it } from 'vitest';
import { mergeProgress } from '@/application/progress/mergeProgress';
import { EMPTY_PAYLOAD, type SoloStorePayload } from '@/application/progress/SoloStorePayload';

const T1 = '2026-06-28T10:00:00.000Z';
const T2 = '2026-06-28T11:00:00.000Z';

function payload(p: Partial<SoloStorePayload>): SoloStorePayload {
  return { entries: [], lockedCells: [], hintsUsed: 0, elapsedSeconds: 0, ...p };
}

// Sort by cell key so set-union order is irrelevant to assertions.
function sortedEntries(p: SoloStorePayload) {
  return p.entries.map(({ r, c, l }) => ({ r, c, l })).sort((a, b) => `${a.r},${a.c}`.localeCompare(`${b.r},${b.c}`));
}
function sortedLocks(p: SoloStorePayload) {
  return [...p.lockedCells].sort((a, b) => `${a.r},${a.c}`.localeCompare(`${b.r},${b.c}`));
}

describe('mergeProgress — letters of the solution (ADR-0135)', () => {
  const cell = { r: 0, c: 0 };
  const revealed = { payload: payload({ entries: [{ ...cell, l: 'A' }], lockedCells: [cell], revealed: [cell] }), updatedAt: T1 };

  it('keeps the mark whichever side has it, over a letter typed later', () => {
    const typed = { payload: payload({ entries: [{ ...cell, l: 'Z' }] }), updatedAt: T2 };
    for (const merged of [mergeProgress(revealed, typed), mergeProgress(typed, revealed)]) {
      expect(sortedEntries(merged)).toEqual([{ ...cell, l: 'A' }]);
      expect(merged.revealed).toEqual([cell]);
    }
  });

  it('remembers the help of either side, even after a restart, and invents none', () => {
    const helped = { payload: payload({ helped: true }), updatedAt: T1 };
    const restarted = { payload: payload({ restartedAt: Date.parse(T2) }), updatedAt: T2 };
    expect(mergeProgress(helped, restarted).helped).toBe(true);
    expect(mergeProgress(restarted, helped).helped).toBe(true);
    expect(mergeProgress(restarted, { payload: EMPTY_PAYLOAD })).not.toHaveProperty('helped');
  });

  it('drops the mark with the grid that was started over', () => {
    expect(mergeProgress(revealed, { payload: payload({ restartedAt: Date.parse(T2) }) }).revealed).toBeUndefined();
  });
});

describe('mergeProgress — filled cells', () => {
  it('unions disjoint cells from both sides', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T1 },
      { payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }), updatedAt: T2 },
    );
    expect(sortedEntries(merged)).toEqual([
      { r: 0, c: 0, l: 'A' },
      { r: 1, c: 1, l: 'B' },
    ]);
  });

  it('keeps the newer blob letter on a per-cell collision (remote newer)', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T1 },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'Z' }] }), updatedAt: T2 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'Z' }]);
  });

  it('keeps the newer blob letter on a per-cell collision (local newer)', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T2 },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'Z' }] }), updatedAt: T1 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'A' }]);
  });

  it('keeps the local-only cell', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 2, c: 3, l: 'L' }] }), updatedAt: T1 },
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 2, c: 3, l: 'L' }]);
  });

  it('keeps the remote-only cell', () => {
    const merged = mergeProgress(
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
      { payload: payload({ entries: [{ r: 4, c: 5, l: 'R' }] }), updatedAt: T1 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 4, c: 5, l: 'R' }]);
  });

  it('treats a missing remote updatedAt as oldest so local wins a collision', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T1 },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'Z' }] }) },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'A' }]);
  });

  it('treats a missing local updatedAt as oldest so remote wins a collision', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }) },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'Z' }] }), updatedAt: T1 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'Z' }]);
  });
});

describe('mergeProgress — locked cells (monotonic union)', () => {
  it('unions validated cells from both sides without duplicates', () => {
    const merged = mergeProgress(
      {
        payload: payload({ lockedCells: [{ r: 0, c: 0 }, { r: 1, c: 1 }] }),
        updatedAt: T1,
      },
      {
        payload: payload({ lockedCells: [{ r: 1, c: 1 }, { r: 2, c: 2 }] }),
        updatedAt: T2,
      },
    );
    expect(sortedLocks(merged)).toEqual([
      { r: 0, c: 0 },
      { r: 1, c: 1 },
      { r: 2, c: 2 },
    ]);
  });

  it('never un-validates a cell when the newer blob lacks it', () => {
    const merged = mergeProgress(
      { payload: payload({ lockedCells: [{ r: 0, c: 0 }] }), updatedAt: T1 },
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
    );
    expect(merged.lockedCells).toEqual([{ r: 0, c: 0 }]);
  });
});

describe('mergeProgress — locked letters are authoritative over unlocked collisions', () => {
  // Solo cells lock only on full validation or a hint, so a locked letter is correct and must never lose to an unlocked guess on the newer blob.
  it('keeps the validated letter when the other side has a newer unlocked guess', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'R' }] }), updatedAt: T2 },
      {
        payload: payload({
          entries: [{ r: 0, c: 0, l: 'S' }],
          lockedCells: [{ r: 0, c: 0 }],
        }),
        updatedAt: T1,
      },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'S' }]);
  });

  it('symmetric — local validated letter beats remote newer unlocked guess', () => {
    const merged = mergeProgress(
      {
        payload: payload({
          entries: [{ r: 0, c: 0, l: 'S' }],
          lockedCells: [{ r: 0, c: 0 }],
        }),
        updatedAt: T1,
      },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'R' }] }), updatedAt: T2 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'S' }]);
  });

  it('falls back to the timestamp tiebreak when neither side has the cell locked', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T2 },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'Z' }] }), updatedAt: T1 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'A' }]);
  });
});

describe('mergeProgress — hints used (max)', () => {
  it('takes the max of both sides', () => {
    const merged = mergeProgress(
      { payload: payload({ hintsUsed: 3 }), updatedAt: T2 },
      { payload: payload({ hintsUsed: 5 }), updatedAt: T1 },
    );
    expect(merged.hintsUsed).toBe(5);
  });

  it('is 0 when neither side recorded a hint', () => {
    const merged = mergeProgress(
      { payload: EMPTY_PAYLOAD, updatedAt: T1 },
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
    );
    expect(merged.hintsUsed).toBe(0);
  });
});

describe('mergeProgress — elapsed seconds (max)', () => {
  it('takes the larger elapsed time across devices', () => {
    const merged = mergeProgress(
      { payload: payload({ elapsedSeconds: 120 }), updatedAt: T2 },
      { payload: payload({ elapsedSeconds: 305 }), updatedAt: T1 },
    );
    expect(merged.elapsedSeconds).toBe(305);
  });

  it('keeps the only non-zero side when the other is fresh (disjoint)', () => {
    const merged = mergeProgress(
      { payload: payload({ elapsedSeconds: 88 }), updatedAt: T1 },
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
    );
    expect(merged.elapsedSeconds).toBe(88);
  });

  it('is 0 when neither side has elapsed time', () => {
    const merged = mergeProgress(
      { payload: EMPTY_PAYLOAD, updatedAt: T1 },
      { payload: EMPTY_PAYLOAD, updatedAt: T2 },
    );
    expect(merged.elapsedSeconds).toBe(0);
  });
});

describe('mergeProgress — combined', () => {
  it('merges entries, locks, and hints together', () => {
    const merged = mergeProgress(
      {
        payload: payload({
          entries: [{ r: 0, c: 0, l: 'A' }, { r: 0, c: 1, l: 'B' }],
          lockedCells: [{ r: 0, c: 0 }],
          hintsUsed: 1,
        }),
        updatedAt: T1,
      },
      {
        payload: payload({
          entries: [{ r: 0, c: 1, l: 'X' }, { r: 0, c: 2, l: 'C' }],
          lockedCells: [{ r: 0, c: 2 }],
          hintsUsed: 4,
        }),
        updatedAt: T2,
      },
    );
    expect(sortedEntries(merged)).toEqual([
      { r: 0, c: 0, l: 'A' },
      { r: 0, c: 1, l: 'X' }, // remote newer ⇒ X wins
      { r: 0, c: 2, l: 'C' },
    ]);
    expect(sortedLocks(merged)).toEqual([
      { r: 0, c: 0 },
      { r: 0, c: 2 },
    ]);
    expect(merged.hintsUsed).toBe(4);
  });
});

describe('mergeProgress — each cell has its own time (ADR-0126)', () => {
  const at = (iso: string) => Date.parse(iso);

  it('keeps the latest letter of each cell, whichever copy was saved last', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A', t: 5 }, { r: 0, c: 1, l: 'B', t: 1 }] }), updatedAt: T1 },
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'X', t: 4 }, { r: 0, c: 1, l: 'Y', t: 2 }] }), updatedAt: T2 },
    );
    expect(sortedEntries(merged)).toEqual([{ r: 0, c: 0, l: 'A' }, { r: 0, c: 1, l: 'Y' }]);
  });

  it('does not bring back a letter erased later on the other device', () => {
    const merged = mergeProgress(
      { payload: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }), updatedAt: T1 },
      { payload: payload({ erased: [{ r: 0, c: 0, t: at(T2) }] }) },
    );
    expect(merged.entries).toEqual([]);
    expect(merged.erased).toEqual([{ r: 0, c: 0, t: at(T2) }]);
  });

  it('keeps a letter typed again after the erasure, and a locked one always', () => {
    const erased = { payload: payload({ erased: [{ r: 0, c: 0, t: 5 }] }) };
    const retyped = { payload: payload({ entries: [{ r: 0, c: 0, l: 'B', t: 6 }] }) };
    const locked = { payload: payload({ entries: [{ r: 0, c: 0, l: 'C' }], lockedCells: [{ r: 0, c: 0 }] }) };
    expect(sortedEntries(mergeProgress(erased, retyped))).toEqual([{ r: 0, c: 0, l: 'B' }]);
    expect(sortedEntries(mergeProgress(erased, locked))).toEqual([{ r: 0, c: 0, l: 'C' }]);
  });

  it('drops everything from before a restart', () => {
    const before = payload({ entries: [{ r: 0, c: 0, l: 'A', t: 9 }], lockedCells: [{ r: 0, c: 0 }], hintsUsed: 3, elapsedSeconds: 600 });
    const after = payload({ entries: [{ r: 1, c: 1, l: 'B', t: 3 }], elapsedSeconds: 4, restartedAt: 2 });
    expect(mergeProgress({ payload: before }, { payload: after })).toEqual(after);
  });
});

describe('mergeProgress — laws, on 3,000 generated triples', () => {
  let seed = 20_261_226;
  const below = (n: number): number => {
    seed = (Math.imul(seed, 1_103_515_245) + 12_345) >>> 0;
    return (seed >>> 16) % n;
  };
  const cells = [0, 1, 2].map((c) => ({ r: 0, c }));
  const some = <T,>(items: ReadonlyArray<T>): T[] => items.filter(() => below(2) === 0);

  function generate(): { payload: SoloStorePayload; updatedAt?: string } {
    const typed = some(cells);
    return {
      payload: payload({
        entries: typed.map((cell) => ({ ...cell, l: 'AB'[below(2)], ...(below(3) > 0 && { t: below(3) }) })),
        lockedCells: some(cells),
        erased: cells.filter((cell) => !typed.includes(cell) && below(2) === 0).map((cell) => ({ ...cell, t: below(3) })),
        hintsUsed: below(3),
        elapsedSeconds: below(3),
        ...(below(4) === 0 && { restartedAt: 1 + below(2) }),
      }),
      ...(below(2) === 0 && { updatedAt: new Date(below(3)).toISOString() }),
    };
  }

  const normal = (p: SoloStorePayload) => ({
    ...p,
    entries: [...p.entries].sort((a, b) => a.c - b.c),
    lockedCells: [...p.lockedCells].sort((a, b) => a.c - b.c),
    erased: [...(p.erased ?? [])].sort((a, b) => a.c - b.c),
  });

  it('gives the same result in any order, any grouping, and when repeated', () => {
    for (let i = 0; i < 3_000; i += 1) {
      const [a, b, c] = [generate(), generate(), generate()];
      const ab = { payload: mergeProgress(a, b) };
      expect(normal(mergeProgress(b, a))).toEqual(normal(ab.payload));
      expect(normal(mergeProgress(ab, c))).toEqual(normal(mergeProgress(a, { payload: mergeProgress(b, c) })));
      expect(normal(mergeProgress(ab, b))).toEqual(normal(ab.payload));
    }
  });
});
