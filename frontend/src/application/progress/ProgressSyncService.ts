// The one engine that keeps the device and the account in step (ADR-0126 §4). The device is always written first.

import { mergeProgress } from './mergeProgress';
import type { ProgressSyncClient, RemoteProgressEntry } from './ProgressSyncClient';
import type { SoloProgressBlobStore } from './SoloProgressBlobStore';
import { coerceSoloStorePayload, hasProgress, payloadsEqual, type SoloStorePayload } from './SoloStorePayload';
import type { SyncState, SyncStateStore } from './SyncStateStore';

export interface GridChange {
  readonly puzzleId: string;
  // True when the player started the grid over elsewhere, which voids everything shown here.
  readonly restarted: boolean;
}

export type GridChangeListener = (changes: ReadonlyArray<GridChange>) => void;

export interface ProgressSyncServiceDeps {
  readonly client: ProgressSyncClient;
  readonly blobStore: SoloProgressBlobStore;
  readonly stateStore: SyncStateStore;
  readonly getSessionId: () => string;
  // Reports the grids written by the app's other tabs.
  readonly watchOtherTabs?: (listener: (change: GridChange) => void) => void;
  readonly debounceMs?: number;
  readonly delay?: (ms: number) => Promise<void>;
}

export interface ProgressSyncService {
  // The signed-in account, or null; without one nothing touches the network.
  setAccount(userId: string | null): void;
  // Brings in what changed on the account, then uploads what changed here. `full` re-reads everything.
  sync(options?: { readonly full?: boolean }): Promise<void>;
  // Uploads the grid shortly after a local change, or at the next sync when signed out or offline.
  schedulePush(puzzleId: string): void;
  // Sends the scheduled uploads at once, in a way that survives the page closing.
  flushPending(): void;
  // Told which grids changed on this device through a sync or another tab; returns an unsubscribe.
  subscribe(listener: GridChangeListener): () => void;
  // Counts those changes — the useSyncExternalStore snapshot.
  getRevision(): number;
  // Whether this account's changes were read since the page opened, or could not be; its listeners are told when it turns true.
  hasCaughtUp(userId: string): boolean;
  // The most recent change notified for one grid, so a caller that missed the notification (mounted after it fired) can still read what happened — in particular whether it was a restart.
  getLastChange(puzzleId: string): GridChange | undefined;
}

const DEFAULT_DEBOUNCE_MS = 1500;
const MAX_CONFLICTS = 3;
const MAX_BASES = 100;
// The server accepts 60 writes a minute; a small batch may go faster than that average.
const BURST = 30;
const BURST_PACE_MS = 250;
const LONG_PACE_MS = 1100;

// The timer alone is not worth an upload; it travels with the next one.
const samePlay = (a: SoloStorePayload, b: SoloStorePayload): boolean =>
  payloadsEqual({ ...a, elapsedSeconds: 0 }, { ...b, elapsedSeconds: 0 });

const basesWithout = (state: SyncState, puzzleId: string): SyncState['bases'] =>
  Object.fromEntries(Object.entries(state.bases).filter(([id]) => id !== puzzleId));

function withBase(state: SyncState, puzzleId: string, updatedAt: string): SyncState {
  const others = Object.entries(basesWithout(state, puzzleId)).slice(1 - MAX_BASES);
  return { ...state, bases: Object.fromEntries([...others, [puzzleId, updatedAt]]) };
}

function withUpload(state: SyncState, puzzleId: string, needed: boolean): SyncState {
  if (state.toUpload.includes(puzzleId) === needed) return state;
  const others = state.toUpload.filter((id) => id !== puzzleId);
  return { ...state, toUpload: needed ? [...others, puzzleId] : others };
}

export function createProgressSyncService(deps: ProgressSyncServiceDeps): ProgressSyncService {
  const { client, blobStore, stateStore, getSessionId } = deps;
  const debounceMs = deps.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const delay = deps.delay ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let account: string | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const scheduled = new Set<string>();
  let syncing: Promise<void> | null = null;
  let uploading: Promise<void> = Promise.resolve();
  const listeners = new Set<GridChangeListener>();
  let revision = 0;
  const lastChangeByPuzzle = new Map<string, GridChange>();
  const caughtUp = new Set<string>();

  function notify(changes: ReadonlyArray<GridChange>): void {
    if (changes.length === 0) return;
    revision += 1;
    for (const change of changes) lastChangeByPuzzle.set(change.puzzleId, change);
    for (const listener of listeners) listener(changes);
  }
  function markCaughtUp(userId: string): void {
    if (caughtUp.has(userId)) return;
    caughtUp.add(userId);
    for (const listener of listeners) listener([]);
  }
  deps.watchOtherTabs?.((change) => notify([change]));

  function startOver(userId: string, sessionId: string): SyncState {
    const toUpload = blobStore.listPuzzleIds(sessionId).filter((id) => hasProgress(blobStore.loadPayload(sessionId, id)));
    const state: SyncState = { userId, bases: {}, toUpload };
    stateStore.save(sessionId, state);
    return state;
  }

  // Read from storage every time: another tab may have moved it since.
  function stateOf(userId: string, sessionId: string): SyncState {
    const state = stateStore.load(sessionId);
    return state?.userId === userId ? state : startOver(userId, sessionId);
  }

  function update(userId: string, sessionId: string, change: (state: SyncState) => SyncState): void {
    const before = stateOf(userId, sessionId);
    const after = change(before);
    if (after !== before) stateStore.save(sessionId, after);
  }

  // Merges what the account holds into the device, and says whether the account lacks something in return.
  function receive(sessionId: string, remote: RemoteProgressEntry) {
    const before = blobStore.loadPayload(sessionId, remote.puzzleId);
    const held = coerceSoloStorePayload(remote.payload);
    const merged = mergeProgress({ payload: before }, { payload: held, updatedAt: remote.updatedAt });
    const changed = !payloadsEqual(before, merged);
    const stored = !changed || blobStore.replacePayload(sessionId, remote.puzzleId, merged);
    const restarted = (merged.restartedAt ?? 0) > (before.restartedAt ?? 0);
    return {
      stored,
      changes: changed && stored ? [{ puzzleId: remote.puzzleId, restarted }] : [],
      toUpload: !samePlay(merged, held),
    };
  }

  const isCurrent = (userId: string, sessionId: string): boolean => account === userId && getSessionId() === sessionId;

  async function download(userId: string, sessionId: string): Promise<void> {
    for (;;) {
      const cursor = stateOf(userId, sessionId).cursor;
      const page = await client.changes(cursor);
      if (!isCurrent(userId, sessionId)) return;
      if (page === null) {
        if (cursor === undefined) return;
        update(userId, sessionId, (state) => ({ ...state, cursor: undefined }));
        continue;
      }
      const changes: GridChange[] = [];
      let allStored = true;
      update(userId, sessionId, (before) => {
        let state = before;
        for (const entry of page.items) {
          if (state.bases[entry.puzzleId] === entry.updatedAt) continue;
          const received = receive(sessionId, entry);
          allStored &&= received.stored;
          changes.push(...received.changes);
          state = received.stored
            ? withUpload(withBase(state, entry.puzzleId, entry.updatedAt), entry.puzzleId, received.toUpload)
            : withUpload(state, entry.puzzleId, received.toUpload);
        }
        // Without room for a grid the position stays, so it is offered again once there is some.
        return allStored && page.nextCursor !== undefined ? { ...state, cursor: page.nextCursor } : state;
      });
      notify(changes);
      if (!allStored || !page.hasMore || page.nextCursor === undefined || page.nextCursor === cursor) return;
    }
  }

  async function push(userId: string, sessionId: string, puzzleId: string, keepalive: boolean): Promise<void> {
    for (let attempt = 0; attempt <= MAX_CONFLICTS; attempt += 1) {
      const sent = blobStore.loadPayload(sessionId, puzzleId);
      const base = stateOf(userId, sessionId).bases[puzzleId];
      const result = await client.push(puzzleId, sent as unknown as Record<string, unknown>, base, { keepalive });
      if (!isCurrent(userId, sessionId)) return;
      if (result.kind === 'refused') {
        update(userId, sessionId, (state) => withUpload(state, puzzleId, false));
        return;
      }
      if (result.kind === 'ok') {
        const editedSince = !samePlay(blobStore.loadPayload(sessionId, puzzleId), sent);
        update(userId, sessionId, (state) =>
          withUpload(withBase(state, puzzleId, result.updatedAt), puzzleId, editedSince),
        );
        return;
      }
      const { current } = result;
      if (current === undefined) {
        update(userId, sessionId, (state) => ({ ...state, bases: basesWithout(state, puzzleId) }));
        continue;
      }
      const received = receive(sessionId, current);
      update(userId, sessionId, (state) =>
        received.stored
          ? withUpload(withBase(state, puzzleId, current.updatedAt), puzzleId, received.toUpload)
          : withUpload(state, puzzleId, received.toUpload),
      );
      notify(received.changes);
      if (!received.stored || !received.toUpload) return;
    }
  }

  async function uploadAll(userId: string, sessionId: string): Promise<void> {
    const puzzleIds = stateOf(userId, sessionId).toUpload;
    const pace = puzzleIds.length > BURST ? LONG_PACE_MS : BURST_PACE_MS;
    for (const [i, puzzleId] of puzzleIds.entries()) {
      if (i > 0) await delay(pace);
      if (!isCurrent(userId, sessionId)) return;
      await push(userId, sessionId, puzzleId, false);
    }
  }

  // One upload run at a time, so two never send the same grid on the same base.
  function upload(userId: string, sessionId: string): Promise<void> {
    uploading = uploading.catch(() => {}).then(() => (isCurrent(userId, sessionId) ? uploadAll(userId, sessionId) : undefined));
    return uploading;
  }

  function unschedule(): string[] {
    clearTimeout(timer);
    timer = undefined;
    const puzzleIds = [...scheduled];
    scheduled.clear();
    return puzzleIds;
  }

  return {
    setAccount(userId) {
      account = userId;
      if (userId === null) unschedule();
    },

    sync(options) {
      if (account === null) return Promise.resolve();
      if (syncing !== null && !options?.full) return syncing;
      const userId = account;
      const sessionId = getSessionId();
      const run = (syncing ?? Promise.resolve())
        .catch(() => {})
        .then(async () => {
          if (!isCurrent(userId, sessionId)) return;
          if (options?.full) startOver(userId, sessionId);
          await download(userId, sessionId).finally(() => markCaughtUp(userId));
          if (isCurrent(userId, sessionId)) await upload(userId, sessionId);
        })
        .finally(() => {
          if (syncing === run) syncing = null;
        });
      syncing = run;
      return run;
    },

    schedulePush(puzzleId) {
      const sessionId = getSessionId();
      const state = account === null ? stateStore.load(sessionId) : stateOf(account, sessionId);
      if (state === null) return;
      const after = withUpload(state, puzzleId, true);
      if (after !== state) stateStore.save(sessionId, after);
      if (account === null) return;
      const userId = account;
      scheduled.add(puzzleId);
      clearTimeout(timer);
      timer = setTimeout(() => {
        unschedule();
        // Offline or refused for now: the grid stays marked and goes with the next sync.
        void upload(userId, sessionId).catch(() => {});
      }, debounceMs);
    },

    flushPending() {
      if (account === null) return;
      const [userId, sessionId] = [account, getSessionId()];
      // Not queued behind a running upload, which may never end once the page is gone.
      for (const puzzleId of unschedule()) void push(userId, sessionId, puzzleId, true).catch(() => {});
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    getRevision: () => revision,

    hasCaughtUp: (userId) => caughtUp.has(userId),

    getLastChange: (puzzleId) => lastChangeByPuzzle.get(puzzleId),
  };
}
