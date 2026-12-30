// storage failures are non-fatal — every helper degrades to a no-op rather than throw.

import type { SoloEntry, SoloLockedCell } from '@/application/solo/SoloEntriesStore';
import type { GridChange } from '@/application/progress/ProgressSyncService';
import type { SyncState } from '@/application/progress/SyncStateStore';
import { mergeProgress } from '@/application/progress/mergeProgress';
import {
  coerceSoloStorePayload,
  EMPTY_PAYLOAD,
  hasProgress,
  type SoloStorePayload,
} from '@/application/progress/SoloStorePayload';
import { keepForPlayer } from './localStorageSession';

// One value per grid, so a letter never rewrites the whole history (ADR-0126).
const GRID_PREFIX = 'bliss.solo.grid.';
const OLD_PREFIX = 'bliss.solo.entries.';
const LEGACY_KEY = 'bliss.solo.entries';
const SYNC_PREFIX = 'bliss.solo.sync.';
const OLD_SYNC_KEY = 'bliss.solo.reconciledUserId';

const gridKey = (sessionId: string, puzzleId: string): string => `${GRID_PREFIX}${sessionId}.${puzzleId}`;

// Flat lists: thousands of finished grids must fit in the browser's 5 MB, so locked letters carry no time.
function encodeGrid(grid: SoloStorePayload): string {
  const times = grid.entries.map((e) => e.t ?? 0);
  return JSON.stringify({
    e: grid.entries.flatMap(({ r, c, l }) => [r, c, l]),
    t: times.some((t) => t > 0) ? times : undefined,
    k: grid.lockedCells.flatMap(({ r, c }) => [r, c]),
    x: grid.erased?.flatMap(({ r, c, t }) => [r, c, t]),
    v: grid.revealed?.flatMap(({ r, c }) => [r, c]),
    a: grid.helped,
    h: grid.hintsUsed || undefined,
    s: grid.elapsedSeconds || undefined,
    b: grid.restartedAt,
  });
}

function rows(flat: unknown, width: number): unknown[][] {
  if (!Array.isArray(flat)) return [];
  return Array.from({ length: Math.floor(flat.length / width) }, (_, i) => flat.slice(i * width, (i + 1) * width));
}

function decodeGrid(raw: string): SoloStorePayload {
  const stored = JSON.parse(raw) as Record<string, unknown> | null;
  const times = Array.isArray(stored?.t) ? stored.t : [];
  const blob = coerceSoloStorePayload({
    entries: rows(stored?.e, 3).map(([r, c, l], i) => ({ r, c, l, t: times[i] || undefined })),
    lockedCells: rows(stored?.k, 2).map(([r, c]) => ({ r, c })),
    erased: rows(stored?.x, 3).map(([r, c, t]) => ({ r, c, t })),
    revealed: rows(stored?.v, 2).map(([r, c]) => ({ r, c })),
    helped: stored?.a,
    hintsUsed: stored?.h,
    elapsedSeconds: stored?.s,
    restartedAt: stored?.b,
  });
  return withTimes(blob, typeof stored?.u === 'string' ? stored.u : undefined);
}

// Unlocked letters without a time get the one of their whole grid, which older versions stored instead; locked ones lose theirs.
function withTimes(blob: SoloStorePayload, updatedAt?: string): SoloStorePayload {
  return mergeProgress({ payload: blob, updatedAt }, { payload: EMPTY_PAYLOAD });
}

// Later than anything already in the grid, so a slow clock can still replace a letter it has just received.
function nextTime(grid: SoloStorePayload): number {
  const latest = [...grid.entries, ...(grid.erased ?? [])].reduce((max, e) => Math.max(max, e.t ?? 0), grid.restartedAt ?? 0);
  return Math.max(Date.now(), latest + 1);
}

// The calendar reads every daily in one pass; comparing the raw text skips the re-parse and still sees writes from other tabs.
const parsed = new Map<string, { readonly raw: string; readonly grid: SoloStorePayload }>();

function readGrid(sessionId: string, puzzleId: string): SoloStorePayload {
  splitOldStore(sessionId);
  const key = gridKey(sessionId, puzzleId);
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (!raw) return EMPTY_PAYLOAD;
    const known = parsed.get(key);
    if (known?.raw === raw) return known.grid;
    const grid = decodeGrid(raw);
    parsed.set(key, { raw, grid });
    return grid;
  } catch {
    // localStorage threw or JSON was malformed — treat as an untouched grid.
    return EMPTY_PAYLOAD;
  }
}

// Returns false when the browser refused to store: private mode, quota exhausted, sandboxed.
function writeGrid(sessionId: string, puzzleId: string, grid: SoloStorePayload): boolean {
  const key = gridKey(sessionId, puzzleId);
  try {
    if (!hasProgress(grid)) {
      parsed.delete(key);
      globalThis.localStorage?.removeItem(key);
      return true;
    }
    const raw = encodeGrid(grid);
    if (globalThis.localStorage?.getItem(key) === raw) return true;
    keepForPlayer(key, raw);
    parsed.set(key, { raw, grid });
    return true;
  } catch {
    return false;
  }
}

function decodeOldStore(raw: string): Map<string, SoloStorePayload> {
  const grids = new Map<string, SoloStorePayload>();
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
    const updatedAt = typeof fields?.localUpdatedAt === 'string' ? fields.localUpdatedAt : undefined;
    grids.set(puzzleId, withTimes(coerceSoloStorePayload(fields), updatedAt));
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

function mergeWithStored(sessionId: string, puzzleId: string, old: SoloStorePayload): SoloStorePayload {
  try {
    const raw = globalThis.localStorage?.getItem(gridKey(sessionId, puzzleId)) ?? null;
    return raw === null ? old : mergeProgress({ payload: decodeGrid(raw) }, { payload: old });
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
  const t = nextTime(grid);
  const elsewhere = (e: { r: number; c: number }) => !(e.r === row && e.c === column);
  const entries = grid.entries.filter(elsewhere);
  const erased = (grid.erased ?? []).filter(elsewhere);
  if (letter) entries.push({ r: row, c: column, l: letter, t });
  else if (entries.length < grid.entries.length) erased.push({ r: row, c: column, t });
  else return;
  writeGrid(sessionId, puzzleId, { ...grid, entries, erased: erased.length > 0 ? erased : undefined });
}

/** Load the locked-cell coordinates for a puzzle, or `[]` if none. */
export function loadSoloLockedCells(sessionId: string, puzzleId: string): SoloLockedCell[] {
  return readGrid(sessionId, puzzleId).lockedCells.map((e) => ({ row: e.r, column: e.c }));
}

export function saveSoloLockedCell(sessionId: string, puzzleId: string, row: number, column: number): void {
  const grid = readGrid(sessionId, puzzleId);
  if (grid.lockedCells.some((e) => e.r === row && e.c === column)) return;
  writeGrid(sessionId, puzzleId, withTimes({ ...grid, lockedCells: [...grid.lockedCells, { r: row, c: column }] }));
}

export function loadSoloRevealedCells(sessionId: string, puzzleId: string): SoloLockedCell[] {
  return (readGrid(sessionId, puzzleId).revealed ?? []).map((e) => ({ row: e.r, column: e.c }));
}

/** Writes letters of the solution, locks them and remembers where they come from, all at once. */
export function revealSoloLetters(sessionId: string, puzzleId: string, letters: ReadonlyArray<SoloEntry>): void {
  const grid = readGrid(sessionId, puzzleId);
  const cells = letters.map(({ row, column }) => ({ r: row, c: column }));
  const given: SoloStorePayload = { ...EMPTY_PAYLOAD, entries: letters.map(({ row, column, letter }) => ({ r: row, c: column, l: letter })), lockedCells: cells, revealed: cells, helped: true, restartedAt: grid.restartedAt };
  writeGrid(sessionId, puzzleId, mergeProgress({ payload: grid }, { payload: given }));
}

export function isSoloGridHelped(sessionId: string, puzzleId: string): boolean {
  return readGrid(sessionId, puzzleId).helped === true;
}

export function markSoloGridHelped(sessionId: string, puzzleId: string): void {
  writeGrid(sessionId, puzzleId, { ...readGrid(sessionId, puzzleId), helped: true });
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

/** When a letter was last typed or erased, in ms; null when no time is known. */
export function loadSoloLastPlayed(sessionId: string, puzzleId: string): number | null {
  const { entries, erased = [] } = readGrid(sessionId, puzzleId);
  return Math.max(0, ...[...entries, ...erased].map((e) => e.t ?? 0)) || null;
}

export function saveSoloElapsed(sessionId: string, puzzleId: string, seconds: number): void {
  const elapsedSeconds = Number.isFinite(seconds) && seconds >= 0 ? Math.floor(seconds) : 0;
  writeGrid(sessionId, puzzleId, { ...readGrid(sessionId, puzzleId), elapsedSeconds });
}

/** Starts a grid over; the time kept here voids the copy on other devices (ADR-0126). */
export function clearSoloEntriesForPuzzle(sessionId: string, puzzleId: string): void {
  const grid = readGrid(sessionId, puzzleId);
  if (hasProgress(grid)) writeGrid(sessionId, puzzleId, { ...EMPTY_PAYLOAD, ...(grid.helped && { helped: true }), restartedAt: nextTime(grid) });
}

/** The full blob for one puzzle — backs the sync layer's merge (ADR-0075). */
export function loadSoloPayload(sessionId: string, puzzleId: string): SoloStorePayload {
  return readGrid(sessionId, puzzleId);
}

/** Replaces one puzzle's blob wholesale after a sync merge (ADR-0075). */
export function replaceSoloPayload(sessionId: string, puzzleId: string, payload: SoloStorePayload): boolean {
  return writeGrid(sessionId, puzzleId, payload);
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
      if ([GRID_PREFIX, OLD_PREFIX, SYNC_PREFIX].some((prefix) => key.startsWith(prefix))) ls.removeItem(key);
    }
    parsed.clear();
    ls.removeItem(LEGACY_KEY);
    ls.removeItem(OLD_SYNC_KEY);
  } catch {
    // No-op.
  }
}

/** What the sync remembers between visits (ADR-0126). */
export function loadSoloSyncState(sessionId: string): SyncState | null {
  try {
    const state = JSON.parse(globalThis.localStorage?.getItem(`${SYNC_PREFIX}${sessionId}`) ?? 'null');
    return typeof state?.userId === 'string' && Array.isArray(state.toUpload) && state.bases ? state : null;
  } catch {
    return null;
  }
}

export function saveSoloSyncState(sessionId: string, state: SyncState): void {
  try {
    keepForPlayer(`${SYNC_PREFIX}${sessionId}`, JSON.stringify(state));
  } catch {
    // Without room the next sync starts from an older position, which only repeats work.
  }
}

/** Reports grids of this session written by other tabs; the browser never reports a tab's own writes. */
export function watchSoloGrids(getSessionId: () => string, listener: (change: GridChange) => void): void {
  globalThis.addEventListener?.('storage', ({ key, oldValue, newValue }: StorageEvent) => {
    const prefix = gridKey(getSessionId(), '');
    if (key === null || newValue === null || !key.startsWith(prefix)) return;
    const restartOf = (raw: string | null) => (raw === null ? 0 : (decodeGrid(raw).restartedAt ?? 0));
    listener({ puzzleId: key.slice(prefix.length), restarted: restartOf(newValue) > restartOf(oldValue) });
  });
}
