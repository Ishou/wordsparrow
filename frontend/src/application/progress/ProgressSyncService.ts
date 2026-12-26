// Sync orchestrator: background side-channel that reconciles local with the identity-owned blob when authed (ADR-0075).

import { mergeProgress } from './mergeProgress';
import type { ProgressSyncClient, RemoteProgressEntry } from './ProgressSyncClient';
import type { SoloProgressBlobStore } from './SoloProgressBlobStore';
import {
  coerceSoloStorePayload,
  EMPTY_PAYLOAD,
  hasProgress,
  payloadsEqual,
  type SoloStorePayload,
} from './SoloStorePayload';

// Persists which account this device last reconciled; see ADR-0075 for why in-memory isn't enough.
export interface ReconciledUserStore {
  load(): string | null;
  save(userId: string): void;
  clear(): void;
}

export interface ProgressSyncServiceDeps {
  readonly client: ProgressSyncClient;
  readonly blobStore: SoloProgressBlobStore;
  readonly getSessionId: () => string;
  readonly debounceMs?: number;
  readonly maxConflictRetries?: number;
  readonly reconciledStore?: ReconciledUserStore;
  // Gap between successive batch pushes; keeps a many-puzzle sync under the ingress rps cap.
  readonly pushPaceMs?: number;
  // How long a full pull spares the grid-open pull; the calendar has just fetched the same blobs.
  readonly fullPullFreshMs?: number;
  readonly now?: () => number;
  // Injectable timers so tests drive the debounce/pacing deterministically.
  readonly setTimeout?: (fn: () => void, ms: number) => ReturnType<typeof setTimeout>;
  readonly clearTimeout?: (handle: ReturnType<typeof setTimeout>) => void;
  readonly delay?: (ms: number) => Promise<void>;
}

export interface ProgressSyncService {
  // Anon/offline keeps this false → no network call; flipped true by the authed hook (ADR-0075).
  setEnabled(enabled: boolean): void;
  // Batch-pull, merge each into local, push only the blobs the server is missing or behind on.
  pullAndMergeAll(): Promise<void>;
  // Pull+merge one puzzle on grid-open; push back only if local adds something. No-op when disabled or right after a full pull.
  pullAndMergeOne(puzzleId: string): Promise<void>;
  // Runs pullAndMergeAll once per account per device; no-op once this userId is reconciled.
  reconcileOnAuth(userId: string): Promise<void>;
  // Forgets the reconcile marker (sign-out) so a re-auth re-syncs.
  resetReconciled(): void;
  // Debounced single-puzzle push after a local mutation; no-op when disabled.
  schedulePush(puzzleId: string): void;
  // Fires every pending debounced push immediately with keepalive so an edit survives a tab close/hide (ADR-0075). No-op when disabled or nothing pending.
  flushPending(): void;
  // Cancels pending debounce timers (e.g. on sign-out / unmount).
  dispose(): void;
  // Fires after each merge into local (pullAndMergeAll/One) so mount-gated views can re-read; returns an unsubscribe.
  subscribe(listener: () => void): () => void;
  // Monotonic merge counter — the useSyncExternalStore snapshot.
  getRevision(): number;
  // Grows each time a merge brought this puzzle something the device did not have, so an open grid knows to reload.
  getPuzzleRevision(puzzleId: string): number;
}

const DEFAULT_DEBOUNCE_MS = 1500;
const DEFAULT_MAX_CONFLICT_RETRIES = 3;
const DEFAULT_PUSH_PACE_MS = 250;
const DEFAULT_FULL_PULL_FRESH_MS = 60_000;

export function createProgressSyncService(
  deps: ProgressSyncServiceDeps,
): ProgressSyncService {
  const { client, blobStore, getSessionId, reconciledStore } = deps;
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const maxRetries = deps.maxConflictRetries ?? DEFAULT_MAX_CONFLICT_RETRIES;
  const pushPaceMs = deps.pushPaceMs ?? DEFAULT_PUSH_PACE_MS;
  const schedule = deps.setTimeout ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = deps.clearTimeout ?? ((h) => clearTimeout(h));
  const delay =
    deps.delay ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  // Last server-stamped updatedAt seen per puzzle, used as `baseUpdatedAt`.
  const baseUpdatedAt = new Map<string, string>();
  const timers = new Map<string, ReturnType<typeof setTimeout>>();
  const fullPullFreshMs = deps.fullPullFreshMs ?? DEFAULT_FULL_PULL_FRESH_MS;
  const now = deps.now ?? (() => Date.now());
  let lastFullPullAt: number | null = null;
  let enabled = false;
  const listeners = new Set<() => void>();
  let revision = 0;
  function notify(): void {
    revision += 1;
    for (const listener of listeners) listener();
  }

  const puzzleRevisions = new Map<string, number>();
  function saveMerged(sessionId: string, puzzleId: string, local: SoloStorePayload, merged: SoloStorePayload): void {
    blobStore.replacePayload(sessionId, puzzleId, merged);
    if (!payloadsEqual(merged, local)) puzzleRevisions.set(puzzleId, (puzzleRevisions.get(puzzleId) ?? 0) + 1);
  }

  async function pushPuzzle(
    sessionId: string,
    puzzleId: string,
    opts?: { readonly keepalive?: boolean },
  ): Promise<void> {
    let local = blobStore.loadPayload(sessionId, puzzleId);
    for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
      const result = await client.push(
        puzzleId,
        local as unknown as Record<string, unknown>,
        baseUpdatedAt.get(puzzleId),
        opts,
      );
      if (result.kind === 'ok') {
        baseUpdatedAt.set(puzzleId, result.updatedAt);
        return;
      }
      // A keepalive push fires during unload; client.pull() has no keepalive option of its own, so retrying it here risks the browser aborting it mid-teardown. Give up and let the next load reconcile instead.
      if (opts?.keepalive) return;
      // Conflict: re-pull, re-merge with current local, retry.
      const remote = await client.pull(puzzleId);
      const remotePayload: SoloStorePayload = remote
        ? coerceSoloStorePayload(remote.payload)
        : EMPTY_PAYLOAD;
      if (remote) baseUpdatedAt.set(puzzleId, remote.updatedAt);
      else baseUpdatedAt.delete(puzzleId);
      const currentLocal = blobStore.loadPayload(sessionId, puzzleId);
      const merged = mergeProgress(
        { payload: currentLocal, updatedAt: blobStore.loadLocalUpdatedAt(sessionId, puzzleId) },
        { payload: remotePayload, updatedAt: remote?.updatedAt },
      );
      saveMerged(sessionId, puzzleId, currentLocal, merged);
      notify();
      local = merged;
    }
  }

  // Overlapping sync runs would each read the same cached base and the later push would carry one the server has already superseded, which it rejects with 409. Chaining per puzzle makes the second read the base the first stamped.
  const inFlightPush = new Map<string, Promise<void>>();
  const inFlightPull = new Map<string, Promise<void>>();

  function pushPuzzleSerialised(
    sessionId: string,
    puzzleId: string,
    opts?: { readonly keepalive?: boolean },
  ): Promise<void> {
    const prior = inFlightPush.get(puzzleId) ?? Promise.resolve();
    // A push overtaking the grid-open pull would conflict and merge the account's progress unseen by the open grid; an unload cannot wait.
    const pull = opts?.keepalive ? undefined : inFlightPull.get(puzzleId);
    const next = Promise.allSettled([prior, pull]).then(() => pushPuzzle(sessionId, puzzleId, opts));
    inFlightPush.set(puzzleId, next);
    void next.catch(() => {}).then(() => {
      // Only the tail clears the slot, so a push queued behind this one stays chained.
      if (inFlightPush.get(puzzleId) === next) inFlightPush.delete(puzzleId);
    });
    return next;
  }

  // Pushes sequentially with a gap between each so a big batch can't burst past the ingress rps cap.
  async function pushPaced(sessionId: string, puzzleIds: readonly string[]): Promise<void> {
    for (let i = 0; i < puzzleIds.length; i += 1) {
      if (i > 0 && pushPaceMs > 0) await delay(pushPaceMs);
      await pushPuzzleSerialised(sessionId, puzzleIds[i]);
    }
  }

  async function pullAndMergeAll(): Promise<void> {
    const sessionId = getSessionId();
    const startedAt = now();
    const remoteEntries = await client.pullAll();
    const seen = new Set<string>();
    const toPush: string[] = [];
    const mergeRemote = (remote: RemoteProgressEntry): void => {
      seen.add(remote.puzzleId);
      baseUpdatedAt.set(remote.puzzleId, remote.updatedAt);
      const localPayload = blobStore.loadPayload(sessionId, remote.puzzleId);
      const remotePayload = coerceSoloStorePayload(remote.payload);
      const merged = mergeProgress(
        {
          payload: localPayload,
          updatedAt: blobStore.loadLocalUpdatedAt(sessionId, remote.puzzleId),
        },
        { payload: remotePayload, updatedAt: remote.updatedAt },
      );
      saveMerged(sessionId, remote.puzzleId, localPayload, merged);
      // Skip the push when local added nothing the server lacks — the no-op storm.
      if (!payloadsEqual(merged, remotePayload)) toPush.push(remote.puzzleId);
    };
    // Batched: one save for the whole history instead of one per puzzle, which froze the page.
    blobStore.batch(sessionId, () => remoteEntries.forEach(mergeRemote));
    lastFullPullAt = startedAt;
    notify();
    // Local-only puzzles the account never saw: push them up so the union holds. Skip empty buckets — they carry no progress.
    blobStore.batch(sessionId, () => {
      for (const puzzleId of blobStore.listPuzzleIds(sessionId)) {
        if (!seen.has(puzzleId) && hasProgress(blobStore.loadPayload(sessionId, puzzleId))) {
          toPush.push(puzzleId);
        }
      }
    });
    await pushPaced(sessionId, toPush);
  }

  async function pullPuzzle(sessionId: string, puzzleId: string): Promise<void> {
    const remote = await client.pull(puzzleId);
    const remotePayload = remote ? coerceSoloStorePayload(remote.payload) : EMPTY_PAYLOAD;
    if (remote) baseUpdatedAt.set(puzzleId, remote.updatedAt);
    const local = blobStore.loadPayload(sessionId, puzzleId);
    const merged = mergeProgress(
      {
        payload: local,
        updatedAt: blobStore.loadLocalUpdatedAt(sessionId, puzzleId),
      },
      { payload: remotePayload, updatedAt: remote?.updatedAt },
    );
    saveMerged(sessionId, puzzleId, local, merged);
    notify();
    if (!payloadsEqual(merged, remotePayload)) {
      // Not awaited: the grid opens on the merge, and an upload must not hold up its first paint.
      void pushPuzzleSerialised(sessionId, puzzleId).catch(() => {});
    }
  }

  return {
    setEnabled(next: boolean): void {
      enabled = next;
      if (!next) lastFullPullAt = null;
    },

    pullAndMergeAll,

    async pullAndMergeOne(puzzleId: string): Promise<void> {
      const sessionId = getSessionId();
      if (!enabled) return;
      if (lastFullPullAt !== null && now() - lastFullPullAt < fullPullFreshMs) return;
      const pull = pullPuzzle(sessionId, puzzleId);
      inFlightPull.set(puzzleId, pull);
      try {
        await pull;
      } finally {
        if (inFlightPull.get(puzzleId) === pull) inFlightPull.delete(puzzleId);
      }
    },

    async reconcileOnAuth(userId: string): Promise<void> {
      if (reconciledStore?.load() === userId) return;
      await pullAndMergeAll();
      reconciledStore?.save(userId);
    },

    resetReconciled(): void {
      reconciledStore?.clear();
    },

    schedulePush(puzzleId: string): void {
      if (!enabled) return;
      const existing = timers.get(puzzleId);
      if (existing !== undefined) cancel(existing);
      const handle = schedule(() => {
        timers.delete(puzzleId);
        // Offline-first: a transient network failure keeps the local edit and reconciles on the next load (as flushPending does). Swallow so it never becomes an unhandled rejection.
        void pushPuzzleSerialised(getSessionId(), puzzleId).catch(() => {});
      }, debounceMs);
      timers.set(puzzleId, handle);
    },

    flushPending(): void {
      if (!enabled) return;
      const sessionId = getSessionId();
      for (const [puzzleId, handle] of timers) {
        cancel(handle);
        // Keepalive, fire-and-forget, and routed through the same queue so it can't race an in-flight push for this puzzle.
        void pushPuzzleSerialised(sessionId, puzzleId, { keepalive: true }).catch(() => {});
      }
      timers.clear();
    },

    dispose(): void {
      for (const handle of timers.values()) cancel(handle);
      timers.clear();
    },

    subscribe(listener: () => void): () => void {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getRevision(): number {
      return revision;
    },
    getPuzzleRevision: (puzzleId) => puzzleRevisions.get(puzzleId) ?? 0,
  };
}
