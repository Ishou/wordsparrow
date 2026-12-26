import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mergeProgress } from '@/application/progress/mergeProgress';
import {
  createProgressSyncService,
  type ProgressSyncClient,
  type PushResult,
  type ReconciledUserStore,
  type RemoteProgressEntry,
  type SoloProgressBlobStore,
  type SoloStorePayload,
} from '@/application/progress';
import {
  loadSoloPayload,
  clearSoloEntriesForPuzzle,
  listSoloPuzzleIds,
  replaceSoloPayload,
  saveSoloLetter,
  saveSoloLockedCell,
} from '@/infrastructure/session/localStorageSolo';

function memReconciledStore(initial: string | null = null): ReconciledUserStore {
  let value = initial;
  return {
    load: () => value,
    save: (id) => {
      value = id;
    },
    clear: () => {
      value = null;
    },
  };
}

const SESSION = 'anon-session-1';
const PUZZLE = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b';
const T1 = '2026-06-28T10:00:00.000Z';
const T2 = '2026-06-28T11:00:00.000Z';

function payload(p: Partial<SoloStorePayload>): SoloStorePayload {
  return { entries: [], lockedCells: [], hintsUsed: 0, elapsedSeconds: 0, ...p };
}

const SEP = '::';
const seedKey = (s: string, p: string): string => `${s}${SEP}${p}`;

// In-memory blob store keyed by `sessionId::puzzleId` (real impl, not a mock).
function memBlobStore(
  seed: Record<string, SoloStorePayload> = {},
  localTimes: Record<string, string> = {},
): SoloProgressBlobStore {
  const map = new Map<string, SoloStorePayload>(Object.entries(seed));
  const times = new Map<string, string>(Object.entries(localTimes));
  return {
    loadPayload: (s, p) =>
      mergeProgress({ payload: map.get(seedKey(s, p)) ?? payload({}), updatedAt: times.get(seedKey(s, p)) }, { payload: payload({}) }),
    replacePayload: (s, p, v) => {
      map.set(seedKey(s, p), v);
    },
    batch: (_session, work) => work(),
    listPuzzleIds: (s) =>
      [...map.keys()]
        .filter((key) => key.startsWith(`${s}${SEP}`))
        .map((key) => key.slice(s.length + SEP.length)),
  };
}

interface FakeClient extends ProgressSyncClient {
  readonly pushes: Array<{
    puzzleId: string;
    payload: unknown;
    baseUpdatedAt?: string;
    keepalive?: boolean;
  }>;
  readonly pulls: string[];
  pullAllCount: number;
}

function fakeClient(opts: {
  pullAll?: ReadonlyArray<RemoteProgressEntry>;
  pull?: (puzzleId: string) => RemoteProgressEntry | null;
  push?: (n: number) => PushResult;
}): FakeClient {
  const pushes: FakeClient['pushes'] = [];
  const pulls: string[] = [];
  let pushN = 0;
  return {
    pushes,
    pulls,
    pullAllCount: 0,
    async pullAll() {
      this.pullAllCount += 1;
      return opts.pullAll ?? [];
    },
    async pull(puzzleId) {
      pulls.push(puzzleId);
      return opts.pull ? opts.pull(puzzleId) : null;
    },
    async push(puzzleId, payloadArg, baseUpdatedAt, pushOpts) {
      pushes.push({ puzzleId, payload: payloadArg, baseUpdatedAt, keepalive: pushOpts?.keepalive });
      pushN += 1;
      return opts.push ? opts.push(pushN) : { kind: 'ok', updatedAt: T2 };
    },
  };
}

describe('ProgressSyncService — disabled (anon/offline) path', () => {
  it('schedulePush is a no-op while disabled', () => {
    const client = fakeClient({});
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({ [seedKey(SESSION, PUZZLE)]: payload({ hintsUsed: 1 }) }),
      getSessionId: () => SESSION,
      debounceMs: 0,
    });
    service.schedulePush(PUZZLE);
    expect(client.pushes).toHaveLength(0);
  });
});

describe('ProgressSyncService — debounced push on mutation', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it('coalesces rapid mutations into one push after the debounce window', async () => {
    const client = fakeClient({});
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.setEnabled(true);
    service.schedulePush(PUZZLE);
    service.schedulePush(PUZZLE);
    service.schedulePush(PUZZLE);
    expect(client.pushes).toHaveLength(0);
    await vi.advanceTimersByTimeAsync(1500);
    expect(client.pushes).toHaveLength(1);
    expect(client.pushes[0].puzzleId).toBe(PUZZLE);
    vi.useRealTimers();
  });

  it('swallows a rejected push so a transient network failure never surfaces as an unhandled rejection', async () => {
    const client = fakeClient({
      push: () => {
        throw new Error('Failed to fetch');
      },
    });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.setEnabled(true);
    service.schedulePush(PUZZLE);
    // Reaching this assertion without vitest flagging an unhandled rejection proves the `.catch` in schedulePush.
    await vi.advanceTimersByTimeAsync(1500);
    expect(client.pushes).toHaveLength(1);
    vi.useRealTimers();
  });
});

describe('ProgressSyncService — flushPending (unload)', () => {
  it('fires every pending debounced push immediately with keepalive, cancelling the timers', async () => {
    vi.useFakeTimers();
    const client = fakeClient({});
    const p2 = '0190e3a4-7a2c-7c9e-8f1a-000000000002';
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
        [seedKey(SESSION, p2)]: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.setEnabled(true);
    service.schedulePush(PUZZLE);
    service.schedulePush(p2);
    expect(client.pushes).toHaveLength(0);

    service.flushPending();
    // flushPending joins the serialised push queue (a microtask hop), unlike the old direct call.
    await vi.advanceTimersByTimeAsync(0);

    expect(client.pushes).toHaveLength(2);
    expect(client.pushes.every((p) => p.keepalive === true)).toBe(true);
    expect(client.pushes.map((p) => p.puzzleId).sort()).toEqual([p2, PUZZLE].sort());
    // Timers were cancelled, so letting the debounce window elapse fires nothing more.
    await vi.advanceTimersByTimeAsync(1500);
    expect(client.pushes).toHaveLength(2);
    vi.useRealTimers();
  });

  it('updates baseUpdatedAt on a successful keepalive push, so the next push is not built on a stale base', async () => {
    vi.useFakeTimers();
    const client = fakeClient({ push: () => ({ kind: 'ok', updatedAt: T2 }) });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.setEnabled(true);
    service.schedulePush(PUZZLE);
    service.flushPending();
    // Flush the fire-and-forget push's microtask chain (no real timers involved).
    await vi.advanceTimersByTimeAsync(0);

    service.schedulePush(PUZZLE);
    await vi.advanceTimersByTimeAsync(1500);

    expect(client.pushes).toHaveLength(2);
    expect(client.pushes[1].baseUpdatedAt).toBe(T2);
    vi.useRealTimers();
  });

  it('is a no-op when nothing is pending', () => {
    const client = fakeClient({});
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
    });
    service.setEnabled(true);
    service.flushPending();
    expect(client.pushes).toHaveLength(0);
  });

  it('is a no-op while disabled (anon)', () => {
    vi.useFakeTimers();
    const client = fakeClient({});
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.schedulePush(PUZZLE); // disabled → no timer scheduled anyway
    service.flushPending();
    expect(client.pushes).toHaveLength(0);
    vi.useRealTimers();
  });

  it('does not race a pullAndMergeOne push in flight for the same puzzle', async () => {
    const server = { updatedAt: T1 };
    const pushes: Array<{ base?: string; conflicted: boolean }> = [];
    const client: ProgressSyncClient = {
      async pullAll() {
        return [];
      },
      async pull() {
        return {
          puzzleId: PUZZLE,
          payload: payload({}) as unknown as Record<string, unknown>,
          updatedAt: server.updatedAt,
        };
      },
      async push(_puzzleId, _payloadArg, baseUpdatedAt) {
        // Yield so the other writer's push interleaves here, as a real request would.
        await Promise.resolve();
        const conflicted = baseUpdatedAt !== server.updatedAt;
        pushes.push({ base: baseUpdatedAt, conflicted });
        if (conflicted) return { kind: 'conflict' };
        server.updatedAt = `${server.updatedAt}+1`;
        return { kind: 'ok', updatedAt: server.updatedAt };
      },
    };
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({ [seedKey(SESSION, PUZZLE)]: payload({ hintsUsed: 3 }) }),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);

    // A navigation-triggered pullAndMergeOne overlaps a tab-hide flushPending for the same puzzle.
    await Promise.all([
      service.pullAndMergeOne(PUZZLE),
      (async () => {
        service.schedulePush(PUZZLE);
        service.flushPending();
      })(),
    ]);

    expect(pushes.filter((p) => p.conflicted)).toHaveLength(0);
  });

  it('does not retry via client.pull on a conflicted keepalive push, so an unload can never wait on a non-keepalive request', async () => {
    vi.useFakeTimers();
    const client = fakeClient({ push: () => ({ kind: 'conflict' }) });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
      debounceMs: 1500,
    });
    service.setEnabled(true);
    service.schedulePush(PUZZLE);
    service.flushPending();
    // Reaching this assertion without vitest flagging an unhandled rejection proves the conflict is swallowed.
    await vi.advanceTimersByTimeAsync(0);

    expect(client.pushes).toHaveLength(1);
    expect(client.pulls).toHaveLength(0);
    vi.useRealTimers();
  });
});

describe('ProgressSyncService — 409 conflict re-pull/re-merge/re-push', () => {
  it('re-pulls, merges, and re-pushes on a stale-base conflict', async () => {
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }) as unknown as Record<string, unknown>,
      updatedAt: T2,
    };
    const client = fakeClient({
      pull: () => remote,
      push: (n) => (n === 1 ? { kind: 'conflict' } : { kind: 'ok', updatedAt: T2 }),
    });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeAll(); // local-only push path, exercises the conflict loop

    expect(client.pulls).toEqual([PUZZLE]);
    expect(client.pushes).toHaveLength(2);
    // After merge, local holds the union of both letters.
    const merged = blobStore.loadPayload(SESSION, PUZZLE);
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'A' }));
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 1, c: 1, l: 'B' }));
    // Second push carries the re-pulled base timestamp.
    expect(client.pushes[1].baseUpdatedAt).toBe(T2);
  });
});

describe('ProgressSyncService — pullAndMergeAll', () => {
  it('saves each grid once, and nothing when the account has nothing new', async () => {
    localStorage.clear();
    const remotes: RemoteProgressEntry[] = Array.from({ length: 40 }, (_, i) => ({
      puzzleId: `puzzle-${i}`,
      payload: payload({ entries: [{ r: 0, c: i, l: 'A' }] }) as unknown as Record<string, unknown>,
      updatedAt: T1,
    }));
    const service = createProgressSyncService({
      client: fakeClient({ pullAll: remotes }),
      blobStore: {
        loadPayload: loadSoloPayload,
        replacePayload: replaceSoloPayload,
        listPuzzleIds: listSoloPuzzleIds,
        batch: (_session, work) => work(),
      },
      getSessionId: () => SESSION,
      pushPaceMs: 0,
    });
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    try {
      await service.pullAndMergeAll();
      expect(setItem).toHaveBeenCalledTimes(40);
      expect(loadSoloPayload(SESSION, 'puzzle-39').entries).toEqual([{ r: 0, c: 39, l: 'A', t: Date.parse(T1) }]);
      await service.pullAndMergeAll();
      expect(setItem).toHaveBeenCalledTimes(40);
    } finally {
      setItem.mockRestore();
      localStorage.clear();
    }
  });

  it('merges remote entries into local and pushes the union back', async () => {
    const remoteEntry: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }], hintsUsed: 2 }) as unknown as Record<
        string,
        unknown
      >,
      updatedAt: T1,
    };
    const client = fakeClient({ pullAll: [remoteEntry] });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }], hintsUsed: 1 }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
    });
    await service.pullAndMergeAll();

    const merged = blobStore.loadPayload(SESSION, PUZZLE);
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'A' }));
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 1, c: 1, l: 'B' }));
    expect(merged.hintsUsed).toBe(2);
    // The merged blob is pushed back so the server reflects the union.
    expect(client.pushes).toHaveLength(1);
    expect(client.pushes[0].baseUpdatedAt).toBe(T1);
  });

  it('pushes a local-only puzzle the account never saw', async () => {
    const client = fakeClient({ pullAll: [] });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
    });
    await service.pullAndMergeAll();
    expect(client.pushes).toHaveLength(1);
    expect(client.pushes[0].puzzleId).toBe(PUZZLE);
    expect(client.pushes[0].baseUpdatedAt).toBeUndefined();
  });
});

describe('ProgressSyncService — pullAndMergeAll pushes every local-only puzzle', () => {
  it('carries up all puzzles the account never saw', async () => {
    const client = fakeClient({ pullAll: [] });
    const other = '0190e3a4-7a2c-7c9e-8f1a-000000000002';
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      [seedKey(SESSION, other)]: payload({ hintsUsed: 1 }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    await service.pullAndMergeAll();
    expect(client.pushes.map((p) => p.puzzleId).sort()).toEqual([other, PUZZLE].sort());
  });
});

describe('ProgressSyncService — dirty-check skips no-op pushes', () => {
  it('does not push a remote puzzle whose merge equals the server blob', async () => {
    const same = payload({ entries: [{ r: 0, c: 0, l: 'A' }], hintsUsed: 1 });
    const remoteEntry: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: same as unknown as Record<string, unknown>,
      updatedAt: T1,
    };
    const client = fakeClient({ pullAll: [remoteEntry] });
    const blobStore = memBlobStore({ [seedKey(SESSION, PUZZLE)]: same });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    await service.pullAndMergeAll();
    expect(client.pushes).toHaveLength(0);
  });
});

describe('ProgressSyncService — paces batch pushes', () => {
  it('delays between successive pushes to stay under the ingress rate limit', async () => {
    const client = fakeClient({ pullAll: [] });
    const p2 = '0190e3a4-7a2c-7c9e-8f1a-000000000002';
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      [seedKey(SESSION, p2)]: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }),
    });
    const delay = vi.fn(async () => {});
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 250,
      delay,
    });
    await service.pullAndMergeAll();
    expect(client.pushes).toHaveLength(2);
    // One inter-push gap for two pushes; none before the first.
    expect(delay).toHaveBeenCalledTimes(1);
    expect(delay).toHaveBeenCalledWith(250);
  });
});

describe('ProgressSyncService — reconcileOnAuth marker gate', () => {
  it('reconciles once per account on a device, then no-ops on reload', async () => {
    const client = fakeClient({ pullAll: [] });
    const store = memReconciledStore();
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
      reconciledStore: store,
    });
    await service.reconcileOnAuth('user-A');
    await service.reconcileOnAuth('user-A');
    expect(client.pullAllCount).toBe(1);
    expect(store.load()).toBe('user-A');
  });

  it('reconciles again for a different account (account switch)', async () => {
    const client = fakeClient({ pullAll: [] });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
      reconciledStore: memReconciledStore('user-A'),
    });
    await service.reconcileOnAuth('user-A'); // already marked → skip
    await service.reconcileOnAuth('user-B'); // new account → run
    expect(client.pullAllCount).toBe(1);
  });

  it('re-reconciles after resetReconciled (re-sign-in)', async () => {
    const client = fakeClient({ pullAll: [] });
    const store = memReconciledStore();
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
      reconciledStore: store,
    });
    await service.reconcileOnAuth('user-A');
    service.resetReconciled();
    expect(store.load()).toBeNull();
    await service.reconcileOnAuth('user-A');
    expect(client.pullAllCount).toBe(2);
  });
});

describe('ProgressSyncService — pullAndMergeOne (per-grid open)', () => {
  it('is a no-op while disabled (anon/offline)', async () => {
    const client = fakeClient({ pull: () => null });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pulls).toHaveLength(0);
    expect(client.pushes).toHaveLength(0);
  });

  it('skips the pull when a full pull just brought the same blobs', async () => {
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }) as unknown as Record<string, unknown>,
      updatedAt: T2,
    };
    const client = fakeClient({ pullAll: [remote], pull: () => remote });
    const blobStore = memBlobStore();
    let clock = 0;
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      pushPaceMs: 0,
      fullPullFreshMs: 60_000,
      now: () => clock,
    });
    service.setEnabled(true);
    await service.pullAndMergeAll();

    clock = 59_999;
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pulls).toHaveLength(0);
    expect(blobStore.loadPayload(SESSION, PUZZLE).entries).toEqual([expect.objectContaining({ r: 1, c: 1, l: 'B' })]);

    clock = 60_000;
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pulls).toEqual([PUZZLE]);
  });

  it('pulls again after a sign-out, whatever the last full pull', async () => {
    const client = fakeClient({ pull: () => null });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      pushPaceMs: 0,
      now: () => 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeAll();
    service.setEnabled(false);
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pulls).toEqual([PUZZLE]);
  });

  it('merges the remote blob into local for one puzzle', async () => {
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }) as unknown as Record<string, unknown>,
      updatedAt: T2,
    };
    const client = fakeClient({ pull: () => remote });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);

    expect(client.pulls).toEqual([PUZZLE]);
    const merged = blobStore.loadPayload(SESSION, PUZZLE);
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'A' }));
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 1, c: 1, l: 'B' }));
    // Local added 'A', which the server lacked → push the union back.
    await vi.waitFor(() => expect(client.pushes).toHaveLength(1));
    expect(client.pushes[0].baseUpdatedAt).toBe(T2);
  });

  it('resolves once merged, without waiting for the push back to the server', async () => {
    const base = fakeClient({ pull: () => null });
    let pushStarted = false;
    const client: ProgressSyncClient = {
      pullAll: () => base.pullAll(),
      pull: (puzzleId) => base.pull(puzzleId),
      push: () => {
        pushStarted = true;
        return new Promise<PushResult>(() => {});
      },
    };
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({
        [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
      }),
      getSessionId: () => SESSION,
    });
    service.setEnabled(true);

    await service.pullAndMergeOne(PUZZLE);

    await vi.waitFor(() => expect(pushStarted).toBe(true));
  });

  it('keeps a fresh local edit over a stale remote value on grid-open (P→O regression)', async () => {
    // Local typed P (at T2) but the debounced push never reached the server, which still holds an older O (at T1).
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 0, c: 0, l: 'O' }] }) as unknown as Record<string, unknown>,
      updatedAt: T1,
    };
    const client = fakeClient({ pull: () => remote });
    const blobStore = memBlobStore(
      { [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'P' }] }) },
      { [seedKey(SESSION, PUZZLE)]: T2 },
    );
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);

    const merged = blobStore.loadPayload(SESSION, PUZZLE);
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'P' }));
    expect(merged.entries).not.toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'O' }));
    // The fresh edit differs from the server → it is pushed back up.
    await vi.waitFor(() => expect(client.pushes).toHaveLength(1));
  });

  it('a same-device lock write does not poison an unrelated cell collision (cross-device regression)', async () => {
    // Device A types a stale letter at T1, then (still offline) locks an unrelated
    // cell at T2. A lock write must not bump the blob clock, or the T2 stamp would
    // beat a fresher remote letter that a second device pushed at T1.5.
    window.localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date(T1));
    saveSoloLetter(SESSION, PUZZLE, 0, 0, 'X');
    vi.setSystemTime(new Date(T2));
    saveSoloLockedCell(SESSION, PUZZLE, 3, 3);
    vi.useRealTimers();

    const realBlobStore: SoloProgressBlobStore = {
      loadPayload: loadSoloPayload,
      replacePayload: replaceSoloPayload,
      batch: (_session, work) => work(),
      listPuzzleIds: listSoloPuzzleIds,
    };
    const T1_5 = '2026-06-28T10:30:00.000Z';
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 0, c: 0, l: 'Y' }] }) as unknown as Record<string, unknown>,
      updatedAt: T1_5,
    };
    const client = fakeClient({ pull: () => remote });
    const service = createProgressSyncService({
      client,
      blobStore: realBlobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);

    const merged = loadSoloPayload(SESSION, PUZZLE);
    // Remote's T1.5 letter beats local's true T1 edit clock — the T2 lock write must not have masqueraded as the letter's freshness.
    expect(merged.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'Y' }));
    expect(merged.entries).not.toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'X' }));
    // The locked cell is untouched by the remote pull and stays locked regardless of timestamps.
    expect(merged.lockedCells).toContainEqual({ r: 3, c: 3 });
    window.localStorage.clear();
  });

  it('keeps solo progress across an in-place clue correction (same puzzleId, no content-based discard)', async () => {
    // A reported clue is corrected: the daily's payload changes but its puzzleId is preserved
    // (ADR-0108 §4). Progress keyed on puzzleId must survive — the loader must not discard it.
    const client = fakeClient({ pull: () => null });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({
        entries: [{ r: 0, c: 0, l: 'A' }],
        lockedCells: [{ r: 0, c: 0 }],
      }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);

    const kept = blobStore.loadPayload(SESSION, PUZZLE);
    expect(kept.entries).toContainEqual(expect.objectContaining({ r: 0, c: 0, l: 'A' }));
    expect(kept.lockedCells).toContainEqual({ r: 0, c: 0 });
  });

  it('does not push when local adds nothing the server lacks', async () => {
    const same = payload({ entries: [{ r: 0, c: 0, l: 'A' }] });
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: same as unknown as Record<string, unknown>,
      updatedAt: T2,
    };
    const client = fakeClient({ pull: () => remote });
    const blobStore = memBlobStore({ [seedKey(SESSION, PUZZLE)]: same });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pushes).toHaveLength(0);
  });

  it('is a no-op when both local and remote have no progress', async () => {
    const client = fakeClient({ pull: () => null });
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);
    expect(client.pushes).toHaveLength(0);
  });

  it('pushes local up when the account has no remote blob yet', async () => {
    const client = fakeClient({ pull: () => null });
    const blobStore = memBlobStore({
      [seedKey(SESSION, PUZZLE)]: payload({ entries: [{ r: 0, c: 0, l: 'A' }] }),
    });
    const service = createProgressSyncService({
      client,
      blobStore,
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    await service.pullAndMergeOne(PUZZLE);
    await vi.waitFor(() => expect(client.pushes).toHaveLength(1));
    expect(client.pushes[0].baseUpdatedAt).toBeUndefined();
  });
});

describe('ProgressSyncService — merge-completion observable', () => {
  it('starts at revision 0 and notifies subscribers after pullAndMergeAll', async () => {
    const remoteEntry: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }) as unknown as Record<string, unknown>,
      updatedAt: T1,
    };
    const service = createProgressSyncService({
      client: fakeClient({ pullAll: [remoteEntry] }),
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    const seen: number[] = [];
    service.subscribe(() => seen.push(service.getRevision()));
    expect(service.getRevision()).toBe(0);

    await service.pullAndMergeAll();

    expect(seen).toEqual([1]);
    expect(service.getRevision()).toBe(1);
  });

  it('notifies after pullAndMergeOne', async () => {
    const remote: RemoteProgressEntry = {
      puzzleId: PUZZLE,
      payload: payload({ entries: [{ r: 1, c: 1, l: 'B' }] }) as unknown as Record<string, unknown>,
      updatedAt: T1,
    };
    const service = createProgressSyncService({
      client: fakeClient({ pull: () => remote }),
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    const fired = vi.fn();
    service.subscribe(fired);

    await service.pullAndMergeOne(PUZZLE);

    expect(fired).toHaveBeenCalledTimes(1);
    expect(service.getRevision()).toBe(1);
  });

  it('stops notifying after unsubscribe', async () => {
    const service = createProgressSyncService({
      client: fakeClient({ pullAll: [] }),
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    const fired = vi.fn();
    const unsubscribe = service.subscribe(fired);
    unsubscribe();

    await service.pullAndMergeAll();

    expect(fired).not.toHaveBeenCalled();
  });

  it('does not notify when pullAndMergeOne is a disabled no-op', async () => {
    const service = createProgressSyncService({
      client: fakeClient({ pull: () => null }),
      blobStore: memBlobStore(),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    const fired = vi.fn();
    service.subscribe(fired);

    await service.pullAndMergeOne(PUZZLE); // disabled → early return

    expect(fired).not.toHaveBeenCalled();
    expect(service.getRevision()).toBe(0);
  });
});

describe('ProgressSyncService — concurrent pushes for one puzzle', () => {
  // Two sync runs overlap in the wild: HomeScreen and GrillesArchiveScreen each fire
  // pullAndMergeAll on mount, on top of reconcileOnAuth. Both read the same cached
  // baseUpdatedAt, so the second push carries a base the first already superseded → 409.
  it('serialises pushes so the second carries the base the first stamped', async () => {
    const server = { updatedAt: T1 };
    const pushes: Array<{ base?: string; conflicted: boolean }> = [];
    const client: ProgressSyncClient = {
      async pullAll() {
        return [
          {
            puzzleId: PUZZLE,
            payload: payload({}) as unknown as Record<string, unknown>,
            updatedAt: server.updatedAt,
          },
        ];
      },
      async pull() {
        return {
          puzzleId: PUZZLE,
          payload: payload({}) as unknown as Record<string, unknown>,
          updatedAt: server.updatedAt,
        };
      },
      async push(_puzzleId, _payloadArg, baseUpdatedAt) {
        // Yield so an overlapping push interleaves here, as a real request would.
        await Promise.resolve();
        const conflicted = baseUpdatedAt !== server.updatedAt;
        pushes.push({ base: baseUpdatedAt, conflicted });
        if (conflicted) return { kind: 'conflict' };
        server.updatedAt = `${server.updatedAt}+1`;
        return { kind: 'ok', updatedAt: server.updatedAt };
      },
    };
    const service = createProgressSyncService({
      client,
      blobStore: memBlobStore({ [seedKey(SESSION, PUZZLE)]: payload({ hintsUsed: 3 }) }),
      getSessionId: () => SESSION,
      debounceMs: 0,
      pushPaceMs: 0,
    });
    service.setEnabled(true);

    await Promise.all([service.pullAndMergeOne(PUZZLE), service.pullAndMergeOne(PUZZLE)]);

    expect(pushes.filter((p) => p.conflicted)).toHaveLength(0);
  });
});

describe('ProgressSyncService — two devices through one account (ADR-0126)', () => {
  function account(): ProgressSyncClient {
    let row: RemoteProgressEntry | null = null;
    let writes = 0;
    return {
      pullAll: () => Promise.resolve(row === null ? [] : [row]),
      pull: () => Promise.resolve(row),
      push: (puzzleId, pushed, base) => {
        if (row?.updatedAt !== base) return Promise.resolve({ kind: 'conflict' });
        writes += 1;
        row = { puzzleId, payload: structuredClone(pushed), updatedAt: new Date(Date.parse(T1) + writes).toISOString() };
        return Promise.resolve({ kind: 'ok', updatedAt: row.updatedAt });
      },
    };
  }

  function device(client: ProgressSyncClient, session: string) {
    const service = createProgressSyncService({
      client,
      blobStore: {
        loadPayload: loadSoloPayload,
        replacePayload: replaceSoloPayload,
        listPuzzleIds: listSoloPuzzleIds,
        batch: (_session, work) => work(),
      },
      getSessionId: () => session,
      pushPaceMs: 0,
    });
    service.setEnabled(true);
    return {
      sync: () => service.pullAndMergeAll(),
      type: (c: number, letter: string | null) => saveSoloLetter(session, PUZZLE, 0, c, letter),
      restart: () => clearSoloEntriesForPuzzle(session, PUZZLE),
      letters: () =>
        loadSoloPayload(session, PUZZLE)
          .entries.map((e) => `${e.c}${e.l}`)
          .sort()
          .join(' '),
    };
  }

  beforeEach(() => localStorage.clear());
  afterEach(() => localStorage.clear());

  it('keeps an erased letter erased and the latest letter of each cell', async () => {
    const client = account();
    const [phone, laptop] = [device(client, 'phone'), device(client, 'laptop')];
    phone.type(0, 'A');
    phone.type(1, 'B');
    await phone.sync();
    await laptop.sync();
    expect(laptop.letters()).toBe('0A 1B');

    laptop.type(0, null);
    phone.type(1, 'C');
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect([phone.letters(), laptop.letters()]).toEqual(['1C', '1C']);
  });

  it('keeps a restarted grid restarted', async () => {
    const client = account();
    const [phone, laptop] = [device(client, 'phone'), device(client, 'laptop')];
    phone.type(0, 'A');
    await phone.sync();
    await laptop.sync();
    laptop.restart();
    laptop.type(2, 'Z');
    await phone.sync();
    await laptop.sync();
    await phone.sync();
    expect([phone.letters(), laptop.letters()]).toEqual(['2Z', '2Z']);
  });
});
