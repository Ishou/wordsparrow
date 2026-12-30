// Pure merge of two solo-progress blobs, cell by cell (ADR-0126 §3). Commutative, associative and idempotent.

import { cellKey, type SoloStorePayload } from './SoloStorePayload';

export interface TimestampedPayload {
  readonly payload: SoloStorePayload;
  // Write time of the whole blob, for letters that carry no time of their own; missing means oldest.
  readonly updatedAt?: string;
}

const LOCKED_LETTER = 2;
const TYPED = 1;
const LOCK_WITHOUT_LETTER = 0;

interface Cell {
  readonly r: number;
  readonly c: number;
  readonly rank: number;
  readonly t: number;
  // Empty when the player erased the cell.
  readonly l: string;
}

// A total order, so the merge gives the same result whichever side comes first.
function wins(a: Cell, b: Cell): boolean {
  if (a.rank !== b.rank) return a.rank > b.rank;
  if (a.t !== b.t) return a.t > b.t;
  return a.l > b.l;
}

function cellsOf({ payload, updatedAt }: TimestampedPayload): Cell[] {
  const blobTime = updatedAt === undefined ? 0 : Date.parse(updatedAt) || 0;
  const locks = new Set(payload.lockedCells.map((e) => cellKey(e.r, e.c)));
  return [
    ...payload.lockedCells.map(({ r, c }) => ({ r, c, rank: LOCK_WITHOUT_LETTER, t: 0, l: '' })),
    ...(payload.erased ?? []).map(({ r, c, t }) => ({ r, c, rank: TYPED, t, l: '' })),
    ...payload.entries.map(({ r, c, l, t }) =>
      locks.has(cellKey(r, c)) ? { r, c, rank: LOCKED_LETTER, t: 0, l } : { r, c, rank: TYPED, t: t ?? blobTime, l },
    ),
  ];
}

export function mergeProgress(local: TimestampedPayload, remote: TimestampedPayload): SoloStorePayload {
  const restartedAt = Math.max(local.payload.restartedAt ?? 0, remote.payload.restartedAt ?? 0);
  const current = [local, remote].filter((side) => (side.payload.restartedAt ?? 0) === restartedAt);

  const byCell = new Map<string, Cell>();
  for (const cell of current.flatMap(cellsOf)) {
    const key = cellKey(cell.r, cell.c);
    const held = byCell.get(key);
    if (held === undefined || wins(cell, held)) byCell.set(key, cell);
  }
  const merged = [...byCell.values()];
  const erased = merged.filter((e) => e.rank === TYPED && e.l === '').map(({ r, c, t }) => ({ r, c, t }));

  const wasRevealed = new Set(current.flatMap((side) => side.payload.revealed ?? []).map((e) => cellKey(e.r, e.c)));
  const revealed = merged.filter((e) => e.rank === LOCKED_LETTER && wasRevealed.has(cellKey(e.r, e.c))).map(({ r, c }) => ({ r, c }));

  return {
    entries: merged
      .filter((e) => e.l !== '')
      .map(({ r, c, l, t, rank }) => (rank === LOCKED_LETTER ? { r, c, l } : { r, c, l, t })),
    lockedCells: merged.filter((e) => e.rank !== TYPED).map(({ r, c }) => ({ r, c })),
    hintsUsed: Math.max(...current.map((side) => side.payload.hintsUsed)),
    // Two devices both counting ⇒ keep the larger.
    elapsedSeconds: Math.max(...current.map((side) => side.payload.elapsedSeconds)),
    ...(erased.length > 0 && { erased }),
    ...(revealed.length > 0 && { revealed }),
    // Of the two sides even when one of them was started over since.
    ...((local.payload.helped || remote.payload.helped) && { helped: true }),
    ...(restartedAt > 0 && { restartedAt }),
  };
}
