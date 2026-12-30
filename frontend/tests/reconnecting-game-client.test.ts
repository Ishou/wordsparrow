import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createReconnectingGameClient } from '@/infrastructure';
import type {
  ConnectionState,
  GameClient,
  GameEvent,
  Unsubscribe,
} from '@/application/game';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';

// In-memory fake of the inner GameClient. Lets tests drive transport
// transitions deterministically without standing up a real WebSocket.
// The `dispatchConnectionState` helper is the only way the fake exits
// the initial 'disconnected' state — tests build the sequence step by
// step so the wrapper's behaviour at each transition is observable.
function makeFakeInnerClient() {
  const connectCalls: Array<{ lobbyId: LobbyId; code?: string }> = [];
  const disconnectCalls = { count: 0 };
  const giveUpCalls: string[] = [];
  const cellUpdateCalls: Array<{ row: number; column: number; letter: string | null; puzzleId?: string }> = [];
  const cellFocusCalls: Array<Parameters<GameClient['cellFocus']>> = [];
  const connectionSubscribers = new Set<(s: ConnectionState) => void>();
  const eventSubscribers = new Set<(e: GameEvent) => void>();
  let connectionState: ConnectionState = 'disconnected';
  let pendingConnect: { resolve: () => void; reject: (e: Error) => void } | null = null;

  const setConnectionState = (next: ConnectionState) => {
    connectionState = next;
    for (const h of [...connectionSubscribers]) h(next);
  };

  const inner: GameClient = {
    connect: (args) => {
      connectCalls.push({ lobbyId: args.lobbyId, code: args.code });
      setConnectionState('connecting');
      return new Promise<void>((resolve, reject) => {
        pendingConnect = { resolve, reject };
      });
    },
    joinLobby: () => {},
    renameSelf: () => {},
    setGridConfig: () => {},
    setMode: () => {},
    startGame: () => {},
    cellUpdate: (row, column, letter, puzzleId) => {
      // Mirror the bare adapter: sends on a non-open socket throw.
      if (connectionState !== 'connected') {
        throw new Error('WebSocketGameClient: socket is not open');
      }
      cellUpdateCalls.push({ row, column, letter: letter as unknown as string | null, puzzleId });
    },
    cellFocus: (...focus) => {
      if (connectionState !== 'connected') {
        throw new Error('WebSocketGameClient: socket is not open');
      }
      cellFocusCalls.push(focus);
    },
    leaveLobby: () => {},
    rotateCode: () => {},
    removePlayer: () => {},
    rematch: () => {},
    returnToSalon: () => {},
    giveUp: (puzzleId) => {
      if (connectionState !== 'connected') throw new Error('WebSocketGameClient: socket is not open');
      giveUpCalls.push(puzzleId);
    },
    disconnect: () => {
      disconnectCalls.count += 1;
      setConnectionState('disconnected');
    },
    subscribe: (handler) => {
      eventSubscribers.add(handler);
      return () => { eventSubscribers.delete(handler); };
    },
    subscribeDrops: (handler) => {
      let last = connectionState;
      const follow = (next: ConnectionState) => { if (last === 'connected' && next !== 'connected') handler(); last = next; };
      connectionSubscribers.add(follow);
      return () => { connectionSubscribers.delete(follow); };
    },
    subscribeConnectionState: (handler) => {
      connectionSubscribers.add(handler);
      handler(connectionState);
      return () => { connectionSubscribers.delete(handler); };
    },
  };

  return {
    inner,
    connectCalls,
    disconnectCalls,
    cellUpdateCalls,
    cellFocusCalls,
    giveUpCalls,
    dispatchEvent: (event: GameEvent) => {
      for (const h of [...eventSubscribers]) h(event);
    },
    // Test helpers — pair with each pending inner.connect() promise.
    resolveOpen: () => {
      pendingConnect?.resolve();
      pendingConnect = null;
      setConnectionState('connected');
    },
    rejectAndClose: (err: Error) => {
      pendingConnect?.reject(err);
      pendingConnect = null;
      // Real WebSocket adapter: onerror is followed by onclose, which
      // sets 'disconnected'. Mirror that here.
      setConnectionState('disconnected');
    },
    // Mid-session drop — fires onclose without resolving a pending
    // connect promise.
    drop: () => { setConnectionState('disconnected'); },
    getConnectionState: () => connectionState,
  };
}

const collectStates = (client: GameClient): { states: ConnectionState[]; unsubscribe: Unsubscribe } => {
  const states: ConnectionState[] = [];
  const unsubscribe = client.subscribeConnectionState((s) => { states.push(s); });
  return { states, unsubscribe };
};

const lobbyId = '7gQ2xK9p' as LobbyId;
const sessionId = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b' as SessionId;
const pseudonym = 'Joueur 1234' as Pseudonym;

const replay = { type: 'lobbyState', players: [], ownerSessionId: sessionId, state: 'WAITING', gridConfig: { width: 5, height: 5 }, code: 'A2B3C4', game: null } as unknown as GameEvent;

const connectArgs = { lobbyId, sessionId, pseudonym };

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('ReconnectingGameClient', () => {
  it('proxies connect() to the inner client and surfaces "connected" on success', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    expect(fake.connectCalls).toEqual([{ lobbyId, code: undefined }]);
    fake.resolveOpen();
    await p;

    // The wrapper primes with the initial 'disconnected' and then mirrors
    // the inner client's lifecycle: connecting → connected.
    expect(states).toEqual(['disconnected', 'connecting', 'connected']);
  });

  it('retries instantly and silently after a drop from an established connection', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0, // deterministic timing
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    expect(states).toEqual(['disconnected', 'connecting', 'connected']);

    // Mid-session drop: NO externally-visible transition — the instant retry is silent.
    const dropped = vi.fn();
    client.subscribeDrops(dropped);
    fake.drop();
    expect(dropped).toHaveBeenCalledOnce();
    expect(states).toEqual(['disconnected', 'connecting', 'connected']);
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.length).toBe(2);
    expect(states).toEqual(['disconnected', 'connecting', 'connected']);

    // Instant retry succeeds — still zero new state emissions.
    fake.resolveOpen();
    expect(states).toEqual(['disconnected', 'connecting', 'connected']);
  });

  it('comes back without the code it had once the server says the seat is gone', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
    const p = client.connect({ ...connectArgs, code: 'A2B3C4' });
    fake.resolveOpen();
    await p;
    fake.dispatchEvent({ type: 'seatGone' });
    fake.drop();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.map(({ code }) => code)).toEqual(['A2B3C4', undefined]);
  });

  it('surfaces "reconnecting" and enters backoff only after the silent instant retry fails', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;

    fake.drop();
    await vi.advanceTimersByTimeAsync(0); // instant attempt fires
    expect(fake.connectCalls.length).toBe(2);
    fake.rejectAndClose(new Error('still down'));
    // Now — and only now — the outage becomes visible.
    expect(states.at(-1)).toBe('reconnecting');

    await vi.advanceTimersByTimeAsync(499);
    expect(fake.connectCalls.length).toBe(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fake.connectCalls.length).toBe(3);
  });

  it('uses exponential backoff capped at maxDelayMs after the instant first attempt', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      maxDelayMs: 4000,
      firstMinuteMaxDelayMs: 4000,
      maxAttempts: 10,
      jitterRatio: 0,
    });
    collectStates(client);

    // Initial connect succeeds so we enter the reconnect loop with a
    // healthy session, then every subsequent reconnect FAILS so the
    // attempt counter grows monotonically and the delays exhibit pure
    // exponential growth (capped at maxDelayMs).
    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;

    fake.drop();
    // Attempt 1 is instant (silent), then the exponential ladder.
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.length).toBe(2);
    fake.rejectAndClose(new Error('still down'));

    const expectedDelays = [500, 1000, 2000, 4000, 4000];
    let priorConnects = 2;
    for (const delay of expectedDelays) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(fake.connectCalls.length).toBe(priorConnects);
      await vi.advanceTimersByTimeAsync(1);
      priorConnects += 1;
      expect(fake.connectCalls.length).toBe(priorConnects);
      // Reject the in-flight attempt — fake emits 'disconnected' which
      // schedules the next attempt with the next exponential delay.
      fake.rejectAndClose(new Error('still down'));
    }
  });

  it('tries at least every 2 s during the first minute, the time a server takes to be replaced, then every 10 s', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
    void client.connect(connectArgs);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    fake.drop();
    const pauses: number[] = [];
    for (let last = Date.now(); Date.now() - last <= 10_000 && pauses.length < 40;) {
      const before = fake.connectCalls.length;
      await vi.advanceTimersByTimeAsync(100);
      if (fake.connectCalls.length === before) continue;
      pauses.push(Date.now() - last);
      last = Date.now();
      fake.rejectAndClose(new Error('still down'));
    }
    expect(pauses.slice(1, 5)).toEqual([500, 1000, 2000, 2000]);
    const slow = pauses.indexOf(10_000);
    expect(pauses.slice(0, slow).reduce((a, b) => a + b)).toBeGreaterThanOrEqual(60_000);
    expect(new Set(pauses.slice(3, slow))).toEqual(new Set([2000]));
  });

  it('retries indefinitely by default (no terminal give-up)', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      maxDelayMs: 10_000,
      jitterRatio: 0,
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();

    // Fail 20 straight attempts — well past the old 6-attempt budget.
    for (let attempt = 0; attempt < 20; attempt++) {
      await vi.advanceTimersByTimeAsync(10_000);
      fake.rejectAndClose(new Error('still down'));
    }
    expect(fake.connectCalls.length).toBeGreaterThan(7);
    expect(states.at(-1)).toBe('reconnecting');

    // And a late recovery still lands.
    await vi.advanceTimersByTimeAsync(10_000);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    expect(states.at(-1)).toBe('connected');
  });

  it('resets the attempt counter after a successful reconnect', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });
    collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;

    // Drop, recover on the instant attempt — the next drop must get a fresh silent instant attempt, not a mid-ladder delay.
    fake.drop();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.length).toBe(2);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    await vi.advanceTimersByTimeAsync(3_000);

    fake.drop();
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.length).toBe(3);
  });

  it.each([
    ['before its first snapshot', false],
    ['after it', true],
  ])('keeps its pauses growing against a server that accepts then closes: %s', async (_, answers) => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
    const { states } = collectStates(client);
    void client.connect(connectArgs);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    fake.drop();
    const from = Date.now();
    const at: number[] = [];
    while (Date.now() - from < 8_000) {
      const before = fake.connectCalls.length;
      await vi.advanceTimersByTimeAsync(100);
      if (fake.connectCalls.length === before) continue;
      at.push(Date.now() - from);
      fake.resolveOpen();
      if (answers) fake.dispatchEvent(replay);
      fake.drop();
    }
    expect(at).toEqual([100, 600, 1600, 3600, 5600, 7600]);
    expect(states.slice(3).includes('connected')).toBe(answers);
    await vi.advanceTimersByTimeAsync(2_000);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    expect(states.at(-1)).toBe('connected');
  });

  it('tries at once when the network is back or the tab is looked at again, and only while it waits', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
    void client.connect(connectArgs);
    fake.resolveOpen();
    fake.dispatchEvent(replay);
    window.dispatchEvent(new Event('online'));
    expect(fake.connectCalls).toHaveLength(1);
    fake.drop();
    await vi.advanceTimersByTimeAsync(0);
    fake.rejectAndClose(new Error('still down'));
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fake.connectCalls).toHaveLength(2);
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    expect(fake.connectCalls).toHaveLength(3);
    window.dispatchEvent(new Event('online'));
    expect(fake.connectCalls).toHaveLength(3);
    fake.rejectAndClose(new Error('still down'));
    window.dispatchEvent(new Event('online'));
    expect(fake.connectCalls).toHaveLength(4);
    fake.rejectAndClose(new Error('still down'));
    client.disconnect();
    window.dispatchEvent(new Event('online'));
    expect(fake.connectCalls).toHaveLength(4);
  });

  it('gives up after an explicit finite maxAttempts and emits a terminal "disconnected"', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      maxAttempts: 2,
      jitterRatio: 0,
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();
    // attempt 1 — instant
    await vi.advanceTimersByTimeAsync(0);
    expect(fake.connectCalls.length).toBe(2);
    fake.rejectAndClose(new Error('boom'));
    // attempt 2 — last one
    await vi.advanceTimersByTimeAsync(500);
    expect(fake.connectCalls.length).toBe(3);
    fake.rejectAndClose(new Error('boom'));
    // No further attempts; wrapper has emitted terminal 'disconnected'.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fake.connectCalls.length).toBe(3);
    expect(states.at(-1)).toBe('disconnected');
  });

  it('does NOT reconnect after a voluntary disconnect()', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;

    client.disconnect();
    expect(fake.disconnectCalls.count).toBe(1);
    expect(states.at(-1)).toBe('disconnected');

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fake.connectCalls.length).toBe(1);
  });

  it('cancels a pending retry and does not reconnect when disconnect() is called during reconnecting state', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });
    const { states } = collectStates(client);

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;

    fake.drop();
    await vi.advanceTimersByTimeAsync(0); // instant silent attempt
    fake.rejectAndClose(new Error('still down'));
    expect(states.at(-1)).toBe('reconnecting');

    client.disconnect();
    expect(states.at(-1)).toBe('disconnected');
    expect(fake.disconnectCalls.count).toBe(1);

    await vi.advanceTimersByTimeAsync(60_000);
    expect(fake.connectCalls.length).toBe(2); // no further retry fired
  });

  it('forwards write-side methods straight through to the inner client while connected', async () => {
    const fake = makeFakeInnerClient();
    const startGameCalls = { count: 0 };
    const innerOverride: GameClient = {
      ...fake.inner,
      startGame: () => { startGameCalls.count += 1; },
    };
    const client = createReconnectingGameClient({ inner: innerOverride });

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    client.cellUpdate(1, 2, 'A' as never, 'p1');
    client.startGame();

    expect(fake.cellUpdateCalls).toEqual([{ row: 1, column: 2, letter: 'A', puzzleId: 'p1' }]);
    expect(startGameCalls.count).toBe(1);
  });

  it('replays the same connect args on each reconnect attempt (including optional code)', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });

    const p = client.connect({ ...connectArgs, code: 'A2B3C4' });
    fake.resolveOpen();
    await p;
    fake.drop();
    await vi.advanceTimersByTimeAsync(500);

    expect(fake.connectCalls).toEqual([
      { lobbyId, code: 'A2B3C4' },
      { lobbyId, code: 'A2B3C4' },
    ]);
  });

  it('queues cellUpdate during an outage and flushes after the rejoin lobbyState snapshot', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();

    // Typing while the socket is down must not throw; frames are queued with last-write-wins per cell.
    expect(() => {
      client.cellUpdate(0, 1, 'A' as never);
      client.cellUpdate(0, 2, 'B' as never);
      client.cellUpdate(0, 1, 'C' as never);
    }).not.toThrow();
    expect(fake.cellUpdateCalls).toEqual([]);

    await vi.advanceTimersByTimeAsync(0);
    fake.resolveOpen();
    // Reconnected, but the server's replay snapshot has not arrived yet — flushing now would overwrite it.
    expect(fake.cellUpdateCalls).toEqual([]);

    fake.dispatchEvent({
      type: 'lobbyState',
      players: [],
      ownerSessionId: sessionId,
      state: 'IN_PROGRESS',
      gridConfig: { width: 5, height: 5 },
      code: 'A2B3C4',
      game: null,
    });
    expect(fake.cellUpdateCalls).toEqual([
      { row: 0, column: 2, letter: 'B' },
      { row: 0, column: 1, letter: 'C' },
    ]);

    // Queue is drained — a later snapshot must not re-send.
    fake.dispatchEvent({
      type: 'lobbyState',
      players: [],
      ownerSessionId: sessionId,
      state: 'IN_PROGRESS',
      gridConfig: { width: 5, height: 5 },
      code: 'A2B3C4',
      game: null,
    });
    expect(fake.cellUpdateCalls).toHaveLength(2);
  });

  it('drops the letters queued for a race that has given way to the next one', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
    void client.connect(connectArgs);
    fake.resolveOpen();
    fake.drop();
    client.cellUpdate(0, 1, 'A' as never, 'former');
    client.cellUpdate(0, 2, 'B' as never, 'current');
    await vi.advanceTimersByTimeAsync(0);
    fake.resolveOpen();
    fake.dispatchEvent({
      type: 'lobbyState', players: [], ownerSessionId: sessionId, state: 'IN_PROGRESS', mode: 'RACE',
      gridConfig: { width: 5, height: 5 }, code: 'A2B3C4', game: { puzzle: { id: 'current' } } as never,
    });
    expect(fake.cellUpdateCalls).toEqual([{ row: 0, column: 2, letter: 'B', puzzleId: 'current' }]);
  });

  it('queues a cellUpdate made after reconnect but before the lobbyState replay, instead of racing the flush', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();
    client.cellUpdate(0, 1, 'C' as never);

    await vi.advanceTimersByTimeAsync(0);
    fake.resolveOpen();
    // Reconnected but the rejoin's lobbyState replay hasn't arrived — this write must not overtake the queued stale one.
    client.cellUpdate(0, 1, 'X' as never);
    expect(fake.cellUpdateCalls).toEqual([]);

    fake.dispatchEvent({
      type: 'lobbyState',
      players: [],
      ownerSessionId: sessionId,
      state: 'IN_PROGRESS',
      gridConfig: { width: 5, height: 5 },
      code: 'A2B3C4',
      game: null,
    });
    expect(fake.cellUpdateCalls).toEqual([{ row: 0, column: 1, letter: 'X' }]);
  });

  it('drops queued cell writes on a voluntary disconnect', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();
    client.cellUpdate(0, 1, 'A' as never);

    client.disconnect();

    const p2 = client.connect(connectArgs);
    fake.resolveOpen();
    await p2;
    fake.dispatchEvent({
      type: 'lobbyState',
      players: [],
      ownerSessionId: sessionId,
      state: 'WAITING',
      gridConfig: { width: 5, height: 5 },
      code: 'A2B3C4',
      game: null,
    });
    expect(fake.cellUpdateCalls).toEqual([]);
  });

  it.each([
    ['still on', 'p2', ['p1', 'p2']],
    ['followed by another', 'p3', ['p1']],
    ['left for the waiting room', null, ['p1']],
  ])('gives up a race at once, or after the rejoin when it was lost meanwhile, only once: %s', async (_, current, sent) => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({ inner: fake.inner, baseDelayMs: 500, jitterRatio: 0 });
    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    client.giveUp('p1');
    expect(fake.giveUpCalls).toEqual(['p1']);

    fake.drop();
    client.giveUp('p2');
    await vi.advanceTimersByTimeAsync(0);
    fake.resolveOpen();
    expect(fake.giveUpCalls).toEqual(['p1']);
    const snapshot = (id: string | null) => ({
      type: 'lobbyState', players: [], ownerSessionId: sessionId, state: id ? 'IN_PROGRESS' : 'WAITING', gridConfig: { width: 5, height: 5 }, code: 'A2B3C4', game: id && { puzzle: { id } },
    }) as unknown as GameEvent;
    fake.dispatchEvent(snapshot(current));
    fake.dispatchEvent(snapshot('p2'));
    expect(fake.giveUpCalls).toEqual(sent);
  });

  describe('letters around a cut', () => {
    const peer = '0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c' as SessionId;
    const snapshot = (entries: Array<[number, string, SessionId]>, id = 'p1', more: object = {}) => ({
      type: 'lobbyState', players: [], ownerSessionId: sessionId, state: 'IN_PROGRESS', gridConfig: { width: 5, height: 5 }, code: 'A2B3C4',
      game: { puzzle: { id }, entries: entries.map(([column, letter, by]) => ({ row: 0, column, letter, sessionId: by, writtenAt: '2026-12-29T20:00:00Z' })) }, ...more,
    }) as unknown as GameEvent;
    const told = (column: number, letter: string | null, by = sessionId) =>
      ({ type: 'cellUpdated', row: 0, column, letter, sessionId: by, writtenAt: '2026-12-29T20:00:01Z' }) as unknown as GameEvent;
    const playing = () => {
      const fake = makeFakeInnerClient();
      const client = createReconnectingGameClient({ inner: fake.inner, jitterRatio: 0 });
      const heard: GameEvent[] = [];
      client.subscribe((event) => heard.push(event));
      void client.connect(connectArgs);
      fake.resolveOpen();
      const back = async (event: GameEvent) => {
        await vi.advanceTimersByTimeAsync(0);
        fake.resolveOpen();
        fake.cellUpdateCalls.length = 0;
        fake.cellFocusCalls.length = 0;
        heard.length = 0;
        fake.dispatchEvent(event);
        return fake.cellUpdateCalls.map(({ column, letter }) => [column, letter]);
      };
      const type = (column: number, letter: string | null, puzzleId?: string) => client.cellUpdate(0, column, letter as never, puzzleId);
      return { fake, client, heard, back, type };
    };

    it('sends again a letter the server never answered, before those typed since, and not one it answered', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(0, 'A');
      fake.dispatchEvent(told(0, 'A'));
      type(1, 'B');
      type(2, 'C');
      fake.drop();
      type(3, 'D');
      type(1, 'E');
      expect(await back(snapshot([[0, 'A', sessionId]]))).toEqual([[2, 'C'], [3, 'D'], [1, 'E']]);
      fake.dispatchEvent(snapshot([[0, 'A', sessionId]]));
      expect(fake.cellUpdateCalls).toHaveLength(3);
    });

    it('keeps a letter until the answer that names it, not one about the letter it replaced', async () => {
      const { fake, back, type } = playing();
      type(1, 'B');
      type(1, 'C');
      fake.dispatchEvent(told(1, 'B'));
      fake.drop();
      expect(await back(snapshot([[1, 'B', sessionId]]))).toEqual([[1, 'C']]);
    });

    it('sends the last letter typed when the server kept the one before, without a word', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'B');
      type(1, 'C');
      fake.drop();
      expect(await back(snapshot([[1, 'B', sessionId]]))).toEqual([[1, 'C']]);
    });

    it('never comes back over what somebody else has written since, told before the cut or before the snapshot', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'B');
      fake.dispatchEvent(told(1, 'X', peer));
      type(2, 'C');
      fake.drop();
      type(3, 'D');
      await vi.advanceTimersByTimeAsync(0);
      fake.resolveOpen();
      fake.cellUpdateCalls.length = 0;
      fake.dispatchEvent(told(2, 'Y', peer));
      fake.dispatchEvent(told(3, 'Z', peer));
      fake.dispatchEvent(snapshot([[1, 'X', peer], [2, 'Y', peer], [3, 'Z', peer]]));
      expect(fake.cellUpdateCalls).toEqual([]);
      fake.drop();
      expect(await back(snapshot([[1, 'X', peer]]))).toEqual([]);
    });

    it('writes over a letter it knew of, whether told live or by a later snapshot', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      fake.dispatchEvent(snapshot([[1, 'K', peer]]));
      fake.dispatchEvent(told(2, 'L', peer));
      fake.drop();
      type(1, 'B');
      type(2, 'C');
      expect(await back(snapshot([[1, 'K', peer], [2, 'L', peer]]))).toEqual([[1, 'B'], [2, 'C']]);
    });

    it('sends a letter again as long as cuts take it away', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'B');
      for (let cut = 0; cut < 2; cut++) {
        fake.drop();
        expect(await back(snapshot([]))).toEqual([[1, 'B']]);
      }
    });

    it('forgets the letters and the cursor of a grid once the next one starts', async () => {
      const { fake, client, back, type } = playing();
      type(1, 'B');
      client.cellFocus(0, 1, 'across');
      fake.dispatchEvent({ type: 'gameStarted', puzzle: { id: 'p2' } } as unknown as GameEvent);
      fake.drop();
      expect(await back(snapshot([], 'p2'))).toEqual([]);
      expect(fake.cellFocusCalls).toEqual([]);
    });

    it('keeps the first letters of another game, typed before its first snapshot', async () => {
      const { fake, client, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      client.disconnect();
      void client.connect(connectArgs);
      type(1, 'B');
      expect(await back(snapshot([], 'p2'))).toEqual([[1, 'B']]);
    });

    it('sends nothing the server already has', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([[2, 'K', peer]]));
      type(1, 'B');
      type(2, null);
      fake.drop();
      expect(await back(snapshot([[1, 'B', sessionId]]))).toEqual([]);
    });

    it('leaves what somebody else wrote since, and says so to the screen', async () => {
      const { fake, back, heard, type } = playing();
      fake.dispatchEvent(snapshot([[2, 'K', peer]]));
      type(1, 'B');
      fake.drop();
      type(2, 'C');
      const replay = snapshot([[1, 'X', peer], [2, 'K', peer]]);
      expect(await back(replay)).toEqual([[2, 'C']]);
      expect(heard).toEqual([{ type: 'cellUpdated', row: 0, column: 1, letter: 'X', sessionId: peer, writtenAt: '2026-12-29T20:00:00Z' }, replay]);
    });

    // The letters of an account go to its last device, so the snapshot gives them this session.
    it('leaves what another device of the same account wrote since, even a letter answered here before', async () => {
      const { fake, back, heard, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'B');
      fake.dispatchEvent(told(1, 'B'));
      type(1, 'C');
      fake.dispatchEvent(told(1, 'C'));
      type(2, 'D');
      fake.drop();
      type(1, 'E');
      type(3, 'F');
      expect(await back(snapshot([[1, 'B', sessionId], [2, 'X', sessionId], [3, 'Y', sessionId]]))).toEqual([]);
      expect(heard.filter((event) => event.type === 'cellUpdated')).toHaveLength(3);
    });

    it('leaves the letter of somebody else, even the same as one sent from here', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'E');
      fake.drop();
      type(1, 'F');
      expect(await back(snapshot([[1, 'E', peer]]))).toEqual([]);
    });

    it('sends the corrected letter again when a second snapshot shows the first one', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'X');
      fake.drop();
      type(1, 'Y');
      expect(await back(snapshot([]))).toEqual([[1, 'Y']]);
      fake.drop();
      expect(await back(snapshot([[1, 'X', sessionId]]))).toEqual([[1, 'Y']]);
    });

    it('takes an answer for the first letter sent that it names, not for those sent after', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      for (const letter of ['A', 'B', 'A']) type(1, letter);
      fake.dispatchEvent(told(1, 'A'));
      fake.drop();
      type(1, 'E');
      expect(await back(snapshot([[1, 'B', sessionId]]))).toEqual([[1, 'E']]);

      const same = playing();
      for (const letter of ['A', 'B', 'A']) same.type(1, letter);
      same.fake.dispatchEvent(told(1, 'A'));
      same.fake.drop();
      expect(await same.back(snapshot([[1, 'B', sessionId]]))).toEqual([[1, 'A']]);
    });

    it('remembers a letter sent before the first snapshot of a connection', async () => {
      const { fake, back, type } = playing();
      type(1, 'B');
      fake.dispatchEvent(snapshot([]));
      type(1, 'A');
      fake.drop();
      expect(await back(snapshot([[1, 'B', sessionId]]))).toEqual([[1, 'A']]);
    });

    it('is done with a letter sent twice at its first answer', async () => {
      const { fake, back, type } = playing();
      type(1, 'A');
      fake.drop();
      expect(await back(snapshot([]))).toEqual([[1, 'A']]);
      fake.dispatchEvent(told(1, 'A'));
      fake.drop();
      expect(await back(snapshot([]))).toEqual([]);
    });

    it('knows its own letter written over one of somebody else', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'E');
      fake.dispatchEvent(told(1, 'X', peer));
      fake.drop();
      type(1, 'F');
      expect(await back(snapshot([[1, 'E', sessionId]]))).toEqual([[1, 'F']]);
    });

    it('asks nothing for a cell found meanwhile, nor for a game that is over', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([]));
      type(1, 'B');
      type(2, 'C');
      fake.dispatchEvent({ type: 'wordLocked', positions: [{ row: 0, column: 1 }], lockedBy: peer } as unknown as GameEvent);
      fake.drop();
      expect(await back(snapshot([]))).toEqual([[2, 'C']]);
      fake.drop();
      type(3, 'D');
      expect(await back(snapshot([], 'p2'))).toEqual([]);
    });

    it('sends every letter again in a race: its first snapshot shows none', async () => {
      const { fake, back, type } = playing();
      fake.dispatchEvent(snapshot([], 'p1', { mode: 'RACE' }));
      type(1, 'B', 'p1');
      type(2, null, 'p1');
      fake.drop();
      expect(await back(snapshot([], 'p1', { mode: 'RACE' }))).toEqual([[1, 'B'], [2, null]]);
    });

    it('announces the cursor again, where it is now, in the same grid only', async () => {
      const { fake, client, back } = playing();
      fake.dispatchEvent(snapshot([]));
      client.cellFocus(0, 1, 'across');
      fake.drop();
      client.cellFocus(0, 2, 'down');
      await back(snapshot([]));
      fake.dispatchEvent(snapshot([]));
      expect(fake.cellFocusCalls).toEqual([[0, 2, 'down']]);
      fake.drop();
      await back(snapshot([], 'p1', { state: 'COMPLETED' }));
      expect(fake.cellFocusCalls).toEqual([]);
      fake.drop();
      await back(snapshot([], 'p2'));
      expect(fake.cellFocusCalls).toEqual([]);
    });
  });

  it('silently drops cellFocus during an outage (ephemeral presence, never queued)', async () => {
    const fake = makeFakeInnerClient();
    const client = createReconnectingGameClient({
      inner: fake.inner,
      baseDelayMs: 500,
      jitterRatio: 0,
    });

    const p = client.connect(connectArgs);
    fake.resolveOpen();
    await p;
    fake.drop();

    expect(() => client.cellFocus(0, 1, 'across')).not.toThrow();
  });

  it('proxies event subscriptions to the inner client', () => {
    const subscribers = new Set<(e: GameEvent) => void>();
    const inner: GameClient = {
      ...makeFakeInnerClient().inner,
      subscribe: (h) => { subscribers.add(h); return () => { subscribers.delete(h); }; },
    };
    const client = createReconnectingGameClient({ inner });
    const received: GameEvent[] = [];
    const off = client.subscribe((e) => received.push(e));

    for (const s of subscribers) {
      s({ type: 'error', errorType: 'x', title: 't' });
    }
    expect(received).toHaveLength(1);
    off();
    for (const s of subscribers) {
      s({ type: 'error', errorType: 'x', title: 't' });
    }
    expect(received).toHaveLength(1);
  });
});
