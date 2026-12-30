// Opaque per-puzzle blob shape synced to identity (ADR-0075).

export interface SoloStoreLock {
  readonly r: number;
  readonly c: number;
}

export interface SoloStoreEntry extends SoloStoreLock {
  readonly l: string;
  // When the letter was typed, in ms. Missing on locked cells, where it decides nothing, and in blobs older than ADR-0126.
  readonly t?: number;
}

export interface SoloStoreErasure extends SoloStoreLock {
  readonly t: number;
}

export interface SoloStorePayload {
  readonly entries: ReadonlyArray<SoloStoreEntry>;
  readonly lockedCells: ReadonlyArray<SoloStoreLock>;
  // Locked cells whose letter came from the solution (ADR-0135).
  readonly revealed?: ReadonlyArray<SoloStoreLock>;
  // True for good once any letter or the whole solution was shown (ADR-0135).
  readonly helped?: true;
  readonly hintsUsed: number;
  // Total seconds spent on the puzzle; monotonic across devices (merge takes max).
  readonly elapsedSeconds: number;
  // Cells emptied by the player, so a merge does not bring the letter back (ADR-0126).
  readonly erased?: ReadonlyArray<SoloStoreErasure>;
  // When the player last started the grid over, in ms; everything older is void.
  readonly restartedAt?: number;
}

export const EMPTY_PAYLOAD: SoloStorePayload = {
  entries: [],
  lockedCells: [],
  hintsUsed: 0,
  elapsedSeconds: 0,
};

export const cellKey = (r: number, c: number): string => `${r},${c}`;

const amount = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;

function cells(value: unknown): Array<{ r: number; c: number; l?: unknown; t?: unknown }> {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (e) => e !== null && typeof e === 'object' && typeof e.r === 'number' && typeof e.c === 'number',
  );
}

// Narrows an opaque server payload to SoloStorePayload; drops malformed members rather than throwing.
export function coerceSoloStorePayload(raw: unknown): SoloStorePayload {
  if (raw == null || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_PAYLOAD;
  const obj = raw as Record<string, unknown>;
  const erased = cells(obj.erased).map(({ r, c, t }) => ({ r, c, t: amount(t) }));
  const revealed = cells(obj.revealed).map(({ r, c }) => ({ r, c }));
  const restartedAt = amount(obj.restartedAt);
  return {
    entries: cells(obj.entries).flatMap(({ r, c, l, t }) => {
      if (typeof l !== 'string' || l === '') return [];
      return [typeof t === 'number' ? { r, c, l, t: amount(t) } : { r, c, l }];
    }),
    lockedCells: cells(obj.lockedCells).map(({ r, c }) => ({ r, c })),
    hintsUsed: amount(obj.hintsUsed),
    elapsedSeconds: amount(obj.elapsedSeconds),
    ...(erased.length > 0 && { erased }),
    ...(revealed.length > 0 && { revealed }),
    ...(obj.helped === true && { helped: true }),
    ...(restartedAt > 0 && { restartedAt }),
  };
}

// True when the blob holds something the player did, including emptying or restarting the grid.
export function hasProgress(payload: SoloStorePayload): boolean {
  return (
    payload.entries.length > 0 ||
    payload.lockedCells.length > 0 ||
    payload.hintsUsed > 0 ||
    payload.elapsedSeconds > 0 ||
    payload.helped === true ||
    (payload.erased?.length ?? 0) > 0 ||
    (payload.restartedAt ?? 0) > 0
  );
}

// Order-independent semantic equality — lets the sync layer skip a no-op push.
export function payloadsEqual(a: SoloStorePayload, b: SoloStorePayload): boolean {
  if (a.hintsUsed !== b.hintsUsed || a.elapsedSeconds !== b.elapsedSeconds) return false;
  if ((a.helped ?? false) !== (b.helped ?? false)) return false;
  if ((a.restartedAt ?? 0) !== (b.restartedAt ?? 0)) return false;
  const letters = new Map(a.entries.map((e) => [cellKey(e.r, e.c), e]));
  const locks = new Set(a.lockedCells.map((e) => cellKey(e.r, e.c)));
  const revealed = new Set((a.revealed ?? []).map((e) => cellKey(e.r, e.c)));
  const erasures = new Map((a.erased ?? []).map((e) => [cellKey(e.r, e.c), e.t]));
  return (
    a.entries.length === b.entries.length &&
    a.lockedCells.length === b.lockedCells.length &&
    revealed.size === (b.revealed?.length ?? 0) &&
    erasures.size === (b.erased?.length ?? 0) &&
    b.entries.every((e) => {
      const other = letters.get(cellKey(e.r, e.c));
      // A missing time is not a difference: sending times alone would re-upload the whole history once.
      return other?.l === e.l && (other.t === e.t || other.t === undefined || e.t === undefined);
    }) &&
    b.lockedCells.every((e) => locks.has(cellKey(e.r, e.c))) &&
    (b.revealed ?? []).every((e) => revealed.has(cellKey(e.r, e.c))) &&
    (b.erased ?? []).every((e) => erasures.get(cellKey(e.r, e.c)) === e.t)
  );
}
