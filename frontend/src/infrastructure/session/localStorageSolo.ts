// storage failures are non-fatal — every helper degrades to a no-op rather than throw.

import type { SoloEntry, SoloLockedCell } from '@/application/solo/SoloEntriesStore';
import { mergeProgress } from '@/application/progress/mergeProgress';
import {
  coerceSoloStorePayload,
  EMPTY_PAYLOAD,
  hasProgress,
  type SoloStorePayload,
} from '@/application/progress/SoloStorePayload';

// One value per grid, so a letter never rewrites the whole history (ADR-0126).
const GRID_PREFIX = 'bliss.solo.grid.';
const OLD_PREFIX = 'bliss.solo.entries.';
const LEGACY_KEY = 'bliss.solo.entries';

interface Grid extends SoloStorePayload {
  // Wall-clock of the last local letter; the sync merge treats a blob newer than the server's as the collision winner (ADR-0075 §4).
  readonly localUpdatedAt?: string;
}

const NO_GRID: Grid = EMPTY_PAYLOAD;

const nowIso = (): string => new Date().toISOString();
const gridKey = (sessionId: string, puzzleId: string): string => `${GRID_PREFIX}${sessionId}.${puzzleId}`;

// Flat lists: thousands of finished grids must fit in the browser's 5 MB.
function encodeGrid(grid: Grid): string {
  return JSON.stringify({
    e: grid.entries.flatMap(({ r, c, l }) => [r, c, l]),
    k: grid.lockedCells.flatMap(({ r, c }) => [r, c]),
    h: grid.hintsUsed || undefined,
    s: grid.elapsedSeconds || undefined,
    u: grid.localUpdatedAt,
  });
}

function decodeGrid(raw: string): Grid {
  const stored = JSON.parse(raw) as { e?: unknown; k?: unknown; h?: unknown; s?: unknown; u?: unknown } | null;
  const e = Array.isArray(stored?.e) ? stored.e : [];
  const k = Array.isArray(stored?.k) ? stored.k : [];
  return {
    ...coerceSoloStorePayload({
      entries: Array.from({ length: Math.floor(e.length / 3) }, (_, i) => ({ r: e[i * 3], c: e[i * 3 + 1], l: e[i * 3 + 2] })),
      lockedCells: Array.from({ length: Math.floor(k.length / 2) }, (_, i) => ({ r: k[i * 2], c: k[i * 2 + 1] })),
      hintsUsed: stored?.h,
      elapsedSeconds: stored?.s,
    }),
    localUpdatedAt: typeof stored?.u === 'string' ? stored.u : undefined,
  };
}

// The calendar reads every daily in one pass; comparing the raw text skips the re-parse and still sees writes from other tabs.
const parsed = new Map<string, { readonly raw: string; readonly grid: Grid }>();

function readGrid(sessionId: string, puzzleId: string): Grid {
  splitOldStore(sessionId);
  const key = gridKey(sessionId, puzzleId);
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return NO_GRID;
    const known = parsed.get(key);
    if (known?.raw === raw) return known.grid;
    const grid = decodeGrid(raw);
    parsed.set(key, { raw, grid });
    return grid;
  } catch {
    // localStorage threw or JSON was malformed — treat as an untouched grid.
    return NO_GRID;
  }
}

// Returns false when the browser refused to store: private mode, quota exhausted, sandboxed.
function writeGrid(sessionId: string, puzzleId: string, grid: Grid): boolean {
  const key = gridKey(sessionId, puzzleId);
  try {
    if (!hasProgress(grid)) {
      parsed.delete(key);
      globalThis.localStorage?.removeItem(key);
      return true;
    }
    const raw = encodeGrid(grid);
    if (globalThis.localStorage?.getItem(key) === raw) return true;
    globalThis.localStorage?.setItem(key, raw);
    parsed.set(key, { raw, grid });
    return true;
  } catch {
    return false;
  }
}

function decodeOldStore(raw: string): Map<string, Grid> {
  const grids = new Map<string, Grid>();
  let store: unknown;
  try {
    store = JSON.parse(raw);
  } catch {
    return grids;
  }
  if (store === null || typeof store !== 'object' || Array.isArray(store)) return grids;
  for (const [puzzleId, bucket] of Object.entries(store)) {
    // The oldest buckets were a bare list of letters.
    const fields = (Array.isArray(bucket) ? { entries: bucket } : bucket) as { localUpdatedAt?: unknown } | null;
    const localUpdatedAt = typeof fields?.localUpdatedAt === 'string' ? fields.localUpdatedAt : undefined;
    grids.set(puzzleId, { ...coerceSoloStorePayload(fields), localUpdatedAt });
  }
  return grids;
}

let unsplittable: string | null = null;

// Runs on every read: a tab still on the previous version can write the old value again at any time.
function splitOldStore(sessionId: string): void {
  const oldKey = `${OLD_PREFIX}${sessionId}`;
  try {
    const storage = globalThis.localStorage;
    const legacy = storage?.getItem(LEGACY_KEY);
    if (legacy != null) {
      if (storage.getItem(oldKey) === null) storage.setItem(oldKey, legacy);
      storage.removeItem(LEGACY_KEY);
    }
    const raw = storage?.getItem(oldKey);
    if (raw == null || raw === unsplittable) return;
    const left = decodeOldStore(raw);
    const saveRest = () => {
      unsplittable = JSON.stringify(Object.fromEntries(left));
      storage.setItem(oldKey, unsplittable);
    };
    for (const [puzzleId, old] of left) {
      const grid = mergeWithStored(sessionId, puzzleId, old);
      if (!writeGrid(sessionId, puzzleId, grid)) {
        // Full: drop the grids already moved from the old value, which makes room for the next ones.
        saveRest();
        if (!writeGrid(sessionId, puzzleId, grid)) return;
      }
      left.delete(puzzleId);
    }
    storage.removeItem(oldKey);
  } catch {
    // Best effort, like every read here.
  }
}

function mergeWithStored(sessionId: string, puzzleId: string, old: Grid): Grid {
  try {
    const raw = globalThis.localStorage?.getItem(gridKey(sessionId, puzzleId)) ?? null;
    if (raw === null) return old;
    const stored = decodeGrid(raw);
    const merged = mergeProgress(
      { payload: stored, updatedAt: stored.localUpdatedAt },
      { payload: old, updatedAt: old.localUpdatedAt },
    );
    const [latest] = [stored.localUpdatedAt, old.localUpdatedAt].filter((at) => at !== undefined).sort().reverse();
    return { ...merged, localUpdatedAt: latest };
  } catch {
    return old;
  }
}

/** Load the persisted entries for a puzzle, or `[]` if none. */
export function loadSoloEntries(sessionId: string, puzzleId: string): SoloEntry[] {
  return readGrid(sessionId, puzzleId).entries.map((e) => ({ row: e.r, column: e.c, letter: e.l }));
}

// null or '' for letter removes the entry.
export function saveSoloLetter(
  sessionId: string,
  puzzleId: string,
  row: number,
  column: number,
  letter: string | null,
): void {
  const grid = readGrid(sessionId, puzzleId);
  const entries = grid.entries.filter((e) => !(e.r === row && e.c === column));
  if (letter) entries.push({ r: row, c: column, l: letter });
  writeGrid(sessionId, puzzleId, { ...grid, entries, localUpdatedAt: nowIso() });
}

/** Load the locked-cell coordinates for a puzzle, or `[]` if none. */
export function loadSoloLockedCells(sessionId: string, puzzleId: string): SoloLockedCell[] {
  return readGrid(sessionId, puzzleId).lockedCells.map((e) => ({ row: e.r, column: e.c }));
}

// Locks, hints and time never advance localUpdatedAt: they merge on their own terms, and a later clock would let old letters win.
export function saveSoloLockedCell(sessionId: string, puzzleId: string, row: number, column: number): void {
  const grid = readGrid(sessionId, puzzleId);
  if (grid.lockedCells.some((e) => e.r === row && e.c === column)) return;
  writeGrid(sessionId, puzzleId, { ...grid, lockedCells: [...grid.lockedCells, { r: row, c: column }] });
}

export function loadSoloHintsUsed(sessionId: string, puzzleId: string): number {
  return readGrid(sessionId, puzzleId).hintsUsed;
}

export function recordSoloHintUsed(sessionId: string, puzzleId: string): void {
  const grid = readGrid(sessionId, puzzleId);
  writeGrid(sessionId, puzzleId, { ...grid, hintsUsed: grid.hintsUsed + 1 });
}

export function loadSoloElapsed(sessionId: string, puzzleId: string): number {
  return readGrid(sessionId, puzzleId).elapsedSeconds;
}

export function saveSoloElapsed(sessionId: string, puzzleId: string, seconds: number): void {
  const elapsedSeconds = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  writeGrid(sessionId, puzzleId, { ...readGrid(sessionId, puzzleId), elapsedSeconds });
}

export function clearSoloEntriesForPuzzle(sessionId: string, puzzleId: string): void {
  splitOldStore(sessionId);
  writeGrid(sessionId, puzzleId, NO_GRID);
}

/** The full blob for one puzzle — backs the sync layer's merge (ADR-0075). */
export function loadSoloPayload(sessionId: string, puzzleId: string): SoloStorePayload {
  const { entries, lockedCells, hintsUsed, elapsedSeconds } = readGrid(sessionId, puzzleId);
  return { entries, lockedCells, hintsUsed, elapsedSeconds };
}

/** Replaces one puzzle's blob wholesale after a sync merge (ADR-0075). */
export function replaceSoloPayload(sessionId: string, puzzleId: string, payload: SoloStorePayload): void {
  // Keeps the local edit clock, so an unpushed edit still outranks a stale remote on the next sync.
  const { localUpdatedAt } = readGrid(sessionId, puzzleId);
  writeGrid(sessionId, puzzleId, { ...payload, localUpdatedAt });
}

/** Wall-clock of the puzzle blob's last local content mutation, or `undefined` if never mutated on this device. */
export function loadSoloLocalUpdatedAt(sessionId: string, puzzleId: string): string | undefined {
  return readGrid(sessionId, puzzleId).localUpdatedAt;
}

/** Puzzle ids the device currently holds local progress for. */
export function listSoloPuzzleIds(sessionId: string): string[] {
  splitOldStore(sessionId);
  const prefix = gridKey(sessionId, '');
  return storedKeys().filter((key) => key.startsWith(prefix)).map((key) => key.slice(prefix.length));
}

function storedKeys(): string[] {
  try {
    const storage = globalThis.localStorage;
    return Array.from({ length: storage?.length ?? 0 }, (_, i) => storage.key(i)).filter((key) => key !== null);
  } catch {
    return [];
  }
}

/** Defensive sweep used by RGPD Art. 17 erase — removes every scoped + legacy key. */
export function clearAllSoloEntriesForEverySession(): void {
  try {
    const ls = globalThis.localStorage;
    if (ls == null) return;
    for (const key of storedKeys()) {
      if (key.startsWith(GRID_PREFIX) || key.startsWith(OLD_PREFIX)) ls.removeItem(key);
    }
    parsed.clear();
    ls.removeItem(LEGACY_KEY);
    ls.removeItem(RECONCILED_USER_KEY);
  } catch {
    // No-op.
  }
}

const RECONCILED_USER_KEY = 'bliss.solo.reconciledUserId';

/** Account this device last batch-reconciled (ADR-0075); gates the once-per-sign-in sync. */
export function loadReconciledUserId(): string | null {
  try {
    return globalThis.localStorage?.getItem(RECONCILED_USER_KEY) ?? null;
  } catch {
    return null;
  }
}

export function saveReconciledUserId(userId: string): void {
  try {
    globalThis.localStorage?.setItem(RECONCILED_USER_KEY, userId);
  } catch {
    // No-op.
  }
}

export function clearReconciledUserId(): void {
  try {
    globalThis.localStorage?.removeItem(RECONCILED_USER_KEY);
  } catch {
    // No-op.
  }
}
