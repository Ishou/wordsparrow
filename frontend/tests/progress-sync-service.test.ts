import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createProgressSyncService,
  type GridChange,
  type ProgressSyncClient,
  type PushResult,
  type RemoteProgressEntry,
  type SyncState,
} from '@/application/progress';
import {
  clearSoloEntriesForPuzzle,
  listSoloPuzzleIds,
  loadSoloPayload,
  loadSoloSyncState,
  replaceSoloPayload,
  saveSoloElapsed,
  saveSoloLetter,
  saveSoloSyncState,
  watchSoloGrids,
} from '@/infrastructure/session/localStorageSolo';

const USER = 'user-1';
const PHONE = 'phone';
const GRID = 'grid-1';
const DEBOUNCE = 1500;

// The account as the server keeps it: one row per grid, a change list, a base check on writes.
function account(pageSize = 200) {
  const rows = new Map<string, RemoteProgressEntry>();
  const calls: string[] = [];
  let writes = 0;
  const server = {
    rows,
    calls,
    offline: false,
    refuses: new Set<string>(),
    // Runs just before the next write is checked, as another device would.
    beforeWrite: null as (() => void) | null,
    store(puzzleId: string, payload: unknown): string {
      writes += 1;
      const updatedAt = new Date(Date.UTC(2026, 5, 28) + writes).toISOString();
      rows.set(puzzleId, { puzzleId, payload: JSON.parse(JSON.stringify(payload)), updatedAt });
      return updatedAt;
    },
    client: {
      async changes(cursor) {
        calls.push(`changes ${cursor ?? 'all'}`);
        if (server.offline) throw new Error('offline');
        if (cursor === 'unreadable') return null;
        const since = [...rows.values()]
          .filter((row) => cursor === undefined || row.updatedAt > cursor)
          .sort((a, b) => (a.updatedAt < b.updatedAt ? -1 : 1));
        const items = since.slice(0, pageSize);
        return { items, nextCursor: items.at(-1)?.updatedAt ?? cursor, hasMore: since.length > pageSize };
      },
      async push(puzzleId, payload, base, opts): Promise<PushResult> {
        calls.push(`push ${puzzleId}${opts?.keepalive ? ' keepalive' : ''}`);
        if (server.offline) throw new Error('offline');
        if (server.refuses.has(puzzleId)) return { kind: 'refused' };
        server.beforeWrite?.();
        server.beforeWrite = null;
        const current = rows.get(puzzleId);
        if (current?.updatedAt !== base) return { kind: 'conflict', current };
        return { kind: 'ok', updatedAt: server.store(puzzleId, payload) };
      },
    } satisfies ProgressSyncClient,
  };
  return server;
}

function device(client: ProgressSyncClient, sessionId = PHONE) {
  const service = createProgressSyncService({
    client,
    blobStore: { loadPayload: loadSoloPayload, replacePayload: replaceSoloPayload, listPuzzleIds: listSoloPuzzleIds },
    stateStore: { load: loadSoloSyncState, save: saveSoloSyncState },
    getSessionId: () => sessionId,
    debounceMs: DEBOUNCE,
    delay: async () => {},
  });
  const changes: GridChange[] = [];
  service.subscribe((changed) => changes.push(...changed));
  return {
    service,
    changes,
    type(column: number, letter: string | null, puzzleId = GRID) {
      saveSoloLetter(sessionId, puzzleId, 0, column, letter);
      service.schedulePush(puzzleId);
    },
    restart() {
      clearSoloEntriesForPuzzle(sessionId, GRID);
      service.schedulePush(GRID);
    },
    letters: (puzzleId = GRID) =>
      loadSoloPayload(sessionId, puzzleId)
        .entries.map((e) => `${e.c}${e.l}`)
        .sort()
        .join(' '),
    state: () => loadSoloSyncState(sessionId) as SyncState,
  };
}

const letter = (l: string, column = 0) => ({ entries: [{ r: 0, c: column, l }] });

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers({ now: Date.UTC(2026, 5, 29) });
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  localStorage.clear();
});

describe('sync — first time on an account', () => {
  it('merges both sides, uploads only what the account lacks, and names the grids that changed', async () => {
    const server = account();
    server.store('same', letter('S'));
    server.store('both', letter('B'));
    server.store('theirs', letter('T'));
    const phone = device(server.client);
    phone.type(0, 'S', 'same');
    phone.type(1, 'A', 'both');
    phone.type(0, 'M', 'mine');
    phone.service.setAccount(USER);
    server.calls.length = 0;
    await phone.service.sync();

    expect(server.calls).toEqual(['changes all', 'push both', 'push mine']);
    expect(phone.letters('both')).toBe('0B 1A');
    expect(phone.letters('theirs')).toBe('0T');
    expect(phone.changes.map((c) => c.puzzleId)).toEqual(['both', 'theirs']);
    expect(phone.state().toUpload).toEqual([]);
  });

  it('starts over for another account', async () => {
    const [first, second] = [account(), account()];
    const phone = device(first.client);
    phone.type(0, 'A');
    phone.service.setAccount(USER);
    await phone.service.sync();
    const other = device(second.client);
    other.service.setAccount('user-2');
    await other.service.sync();
    expect(second.calls).toEqual(['changes all', `push ${GRID}`]);
  });
});

describe('sync — afterwards', () => {
  async function synced(pageSize?: number) {
    const server = account(pageSize);
    server.store(GRID, letter('A'));
    const phone = device(server.client);
    phone.service.setAccount(USER);
    await phone.service.sync();
    server.calls.length = 0;
    phone.changes.length = 0;
    return { server, phone };
  }

  it('is one request when nothing changed, even after a reload', async () => {
    const { server } = await synced();
    const reloaded = device(server.client);
    reloaded.service.setAccount(USER);
    await reloaded.service.sync();
    expect(server.calls).toEqual([expect.stringMatching(/^changes 2026/)]);
    expect(reloaded.service.getRevision()).toBe(0);
  });

  it('follows the pages to the end', async () => {
    const { server, phone } = await synced(2);
    for (let i = 0; i < 5; i += 1) server.store(`grid-${i}`, letter('Z'));
    await phone.service.sync();
    expect(server.calls).toHaveLength(3);
    expect(phone.changes).toHaveLength(5);
  });

  it('reads everything again when the server refuses the cursor, or when asked to', async () => {
    const { server, phone } = await synced();
    saveSoloSyncState(PHONE, { ...phone.state(), cursor: 'unreadable' });
    await phone.service.sync();
    await phone.service.sync({ full: true });
    expect(server.calls).toEqual(['changes unreadable', 'changes all', 'changes all']);
  });

  it('shares a run already under way', async () => {
    const { server, phone } = await synced();
    await Promise.all([phone.service.sync(), phone.service.sync()]);
    expect(server.calls).toHaveLength(1);
  });

  // The small sync state still fits when a whole grid does not.
  function refuseGrids() {
    const write = Storage.prototype.setItem;
    return vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, key, value) {
      if (key.startsWith('bliss.solo.grid.')) throw new DOMException('full', 'QuotaExceededError');
      write.call(this, key, value);
    });
  }

  it('keeps its position when the browser has no room, so the grid is offered again', async () => {
    const { server, phone } = await synced();
    server.store('next', letter('N'));
    const full = refuseGrids();
    await phone.service.sync();
    expect(phone.changes).toEqual([]);
    full.mockRestore();
    await phone.service.sync();
    expect(phone.changes).toEqual([{ puzzleId: 'next', restarted: false }]);
  });

  it('never replaces the account copy of a grid the browser had no room for', async () => {
    const { server, phone } = await synced();
    server.store('next', letter('N'));
    const full = refuseGrids();
    await phone.service.sync();
    full.mockRestore();
    phone.type(1, 'A', 'next');
    await phone.service.sync();
    expect(server.rows.get('next')?.payload).toMatchObject({
      entries: expect.arrayContaining([expect.objectContaining({ c: 0, l: 'N' }), expect.objectContaining({ c: 1, l: 'A' })]),
    });
  });

  it('keeps the account copy when a conflict brings a grid the browser has no room for', async () => {
    const { server, phone } = await synced();
    phone.type(1, 'A', 'next');
    server.store('next', letter('N'));
    const full = refuseGrids();
    await phone.service.sync();
    full.mockRestore();
    await phone.service.sync();
    expect(server.rows.get('next')?.payload).toMatchObject({
      entries: expect.arrayContaining([expect.objectContaining({ c: 0, l: 'N' }), expect.objectContaining({ c: 1, l: 'A' })]),
    });
  });

  it('stops when the player signs out midway', async () => {
    const { server, phone } = await synced();
    server.store(GRID, letter('Z'));
    const run = phone.service.sync();
    phone.service.setAccount(null);
    await run;
    expect(phone.letters()).toBe('0A');
  });
});

describe('catching up', () => {
  it('is said once the changes are read, before the uploads, and only for that account', async () => {
    const server = account();
    const { service, type } = device(server.client);
    type(0, 'A');
    service.setAccount(USER);
    const heard: Array<{ caughtUp: boolean; uploaded: number }> = [];
    service.subscribe(() => heard.push({ caughtUp: service.hasCaughtUp(USER), uploaded: server.rows.size }));
    expect(service.hasCaughtUp(USER)).toBe(false);
    await service.sync();
    expect(heard).toEqual([{ caughtUp: true, uploaded: 0 }]);
    expect(service.hasCaughtUp('user-2')).toBe(false);
    expect(service.getRevision()).toBe(0);
  });

  it('does not wait for an account out of reach', async () => {
    const server = account();
    server.offline = true;
    const { service } = device(server.client);
    service.setAccount(USER);
    await service.sync().catch(() => {});
    expect(service.hasCaughtUp(USER)).toBe(true);
  });
});

describe('uploads', () => {
  function signedIn(server = account()) {
    const phone = device(server.client);
    phone.service.setAccount(USER);
    return { server, phone };
  }

  it('sends several letters once, shortly after the last one', async () => {
    const { server, phone } = signedIn();
    phone.type(0, 'A');
    phone.type(1, 'B');
    expect(server.calls).toEqual([]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(server.calls).toEqual([`push ${GRID}`]);
    expect(phone.state().toUpload).toEqual([]);
  });

  it('keeps a change made offline or signed out for the next sync', async () => {
    const { server, phone } = signedIn();
    server.offline = true;
    phone.type(0, 'A');
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    phone.service.setAccount(null);
    phone.type(0, 'B', 'grid-2');
    server.offline = false;
    const reloaded = device(server.client);
    reloaded.service.setAccount(USER);
    await reloaded.service.sync();
    expect([...server.rows.keys()].sort()).toEqual([GRID, 'grid-2']);
  });

  it('keeps the mark when a letter is typed while the grid is being sent', async () => {
    const { server, phone } = signedIn();
    phone.type(0, 'A');
    server.beforeWrite = () => phone.type(1, 'B');
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(phone.state().toUpload).toEqual([GRID]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(phone.state().toUpload).toEqual([]);
    expect(server.rows.get(GRID)?.payload.entries).toHaveLength(2);
  });

  it('merges what a conflict returns, then sends the result', async () => {
    const { server, phone } = signedIn();
    phone.type(0, 'A');
    server.beforeWrite = () => void server.store(GRID, letter('B', 1));
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(server.calls).toEqual([`push ${GRID}`, `push ${GRID}`]);
    expect(phone.letters()).toBe('0A 1B');
    expect(phone.changes).toEqual([{ puzzleId: GRID, restarted: false }]);
  });

  it('gives up on a grid the server will never take, and sends the others', async () => {
    const { server, phone } = signedIn();
    server.refuses.add(GRID);
    phone.type(0, 'A');
    phone.type(0, 'B', 'grid-2');
    await phone.service.sync();
    expect([...server.rows.keys()]).toEqual(['grid-2']);
    expect(phone.state().toUpload).toEqual([]);
  });

  it('sends the scheduled grids at once when the page closes', async () => {
    const { server, phone } = signedIn();
    phone.type(0, 'A');
    phone.service.flushPending();
    expect(server.calls).toEqual([`push ${GRID} keepalive`]);
    await vi.advanceTimersByTimeAsync(DEBOUNCE);
    expect(server.calls).toHaveLength(1);
  });

  it('never sends for the timer alone', async () => {
    const { server, phone } = signedIn();
    phone.type(0, 'A');
    await phone.service.sync();
    server.calls.length = 0;
    saveSoloElapsed(PHONE, GRID, 90);
    await phone.service.sync();
    expect(server.calls.filter((call) => call.startsWith('push'))).toEqual([]);
  });
});

describe('two devices', () => {
  async function pair() {
    const { client } = account();
    const [phone, laptop] = [device(client), device(client, 'laptop')];
    phone.service.setAccount(USER);
    laptop.service.setAccount(USER);
    phone.type(0, 'A');
    phone.type(1, 'B');
    await phone.service.sync();
    await laptop.service.sync();
    laptop.changes.length = 0;
    return { phone, laptop };
  }

  it('keep an erased letter erased and the latest letter of each cell', async () => {
    const { phone, laptop } = await pair();
    laptop.type(0, null);
    phone.type(1, 'C');
    await phone.service.sync();
    await laptop.service.sync();
    await phone.service.sync();
    expect([phone.letters(), laptop.letters()]).toEqual(['1C', '1C']);
  });

  it('keep a restarted grid restarted, and say so', async () => {
    const { phone, laptop } = await pair();
    phone.restart();
    phone.type(2, 'Z');
    await phone.service.sync();
    await laptop.service.sync();
    expect([phone.letters(), laptop.letters()]).toEqual(['2Z', '2Z']);
    expect(laptop.changes).toEqual([{ puzzleId: GRID, restarted: true }]);
  });

  it('remembers the restart for a caller that subscribes after the notification already fired', async () => {
    const { phone, laptop } = await pair();
    phone.restart();
    phone.type(2, 'Z');
    await phone.service.sync();
    await laptop.service.sync();
    expect(laptop.service.getLastChange(GRID)).toEqual({ puzzleId: GRID, restarted: true });
    expect(laptop.service.getLastChange('unseen')).toBeUndefined();
  });
});

describe('other tabs', () => {
  it('reports the grids they write, for this session only', () => {
    const seen: GridChange[] = [];
    watchSoloGrids(() => PHONE, (change) => seen.push(change));
    const written = (key: string, newValue: string | null, oldValue: string | null = null) =>
      window.dispatchEvent(new StorageEvent('storage', { key, newValue, oldValue }));
    written(`bliss.solo.grid.${PHONE}.${GRID}`, '{"e":[0,0,"A"]}');
    written(`bliss.solo.grid.${PHONE}.${GRID}`, '{"b":5}', '{"e":[0,0,"A"]}');
    written(`bliss.solo.grid.laptop.${GRID}`, '{"e":[]}');
    written(`bliss.solo.sync.${PHONE}`, '{}');
    expect(seen).toEqual([
      { puzzleId: GRID, restarted: false },
      { puzzleId: GRID, restarted: true },
    ]);
  });
});
