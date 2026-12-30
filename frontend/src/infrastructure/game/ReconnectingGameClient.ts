// Reconnect-with-backoff wrapper around the bare `WebSocketGameClient`.
// Same `GameClient` port so the composition root substitutes one for
// the other transparently — every consumer (lobby route, presence
// overlay, banner / toast surfaces) keeps reading the wrapper through
// the application port and sees the wrapper's `reconnecting` state
// instead of the bare adapter's blunt `disconnected`.
//
// Why a wrapper and not a flag inside `WebSocketGameClient`:
//   * Layering — the bare adapter is the "browser primitive" (open a
//     socket, post frames, listen). Backoff policy is composition.
//   * Testability — the wrapper takes any `GameClient` and is exercised
//     against an in-memory fake; the bare adapter is tested with
//     `MockWebSocket`. The two test files stay focused.
//   * Reversibility — turning reconnection off is a one-line change in
//     `main.tsx` (drop the wrapper). No deep edits to the WS code.
//
// State machine the wrapper exposes via `subscribeConnectionState`:
//
//   disconnected ──connect()──▶ connecting ──inner 'connected'──▶ connected
//                                                                       │
//                                                                       │ inner 'disconnected' (involuntary)
//                                                                       ▼
//                                            silent instant retry (no state emission)
//                                                       │ fails
//                                                       ▼
//                                  attempts < max ? reconnecting (backoff delay) : disconnected (terminal)
//                                                       │
//                                                       │ timer fires
//                                                       ▼
//                                                  connecting ──→ (loop above)
//
// Notes on edge cases this handles:
//   1. The first `connect()` rejection still triggers retries — a flaky
//      network at lobby-mount should not require a manual reload.
//      The wrapper's `connect()` returns the inner's first promise
//      verbatim, so the caller still sees the rejection in its
//      `.catch()` and can decide what to surface; the wrapper retries
//      in parallel.
//   2. `disconnect()` sets a "voluntary close" flag the inner state
//      observer reads, so a clean shutdown does NOT schedule a retry.
//   3. `inner.connect()` cannot be called while a socket is held — the
//      bare adapter throws "already connected". The wrapper only calls
//      `connect` after the inner has emitted `'disconnected'`, which
//      the adapter only emits AFTER it clears its `socket` ref.
//   4. A drop from an ESTABLISHED connection gets one instant, silent retry (no state emission) before the outage surfaces and backoff begins.
//   5. A letter counts as written once its `cellUpdated` echo is back. One without an echo when the socket drops is queued with those typed meanwhile (last write per cell), and sent after the rejoin's `lobbyState` replay, unless another player or another device of the account has written another letter there since. A cell erased meanwhile still takes it.
//   6. `cellFocus` is never queued; the last one is announced again after the replay.
//   7. A connection is announced as back at its first `lobbyState`, and the backoff starts over once it has held for a while: a server may accept, even send that snapshot, then close.

import type {
  ConnectionState,
  GameClient,
  GameEvent,
  LobbyStateEvent,
  Unsubscribe,
} from '@/application/game';
import type { LobbyId, Pseudonym, SessionId } from '@/domain/game';

type ScheduleFn = (handler: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
type CancelFn = (handle: ReturnType<typeof setTimeout>) => void;
type RandomFn = () => number;

export interface ReconnectingGameClientOptions {
  readonly inner: GameClient;
  // Maximum reconnect attempts before the wrapper gives up. Default Infinity: retries for as long as the tab stays open (delay capped at `maxDelayMs`).
  readonly maxAttempts?: number;
  // Attempt 1 fires instantly; attempt 2 waits this long (ms), doubling per attempt after, capped at `maxDelayMs`. Default 500.
  readonly baseDelayMs?: number;
  // Maximum delay between attempts (ms), once the outage has lasted a minute. Default 10_000.
  readonly maxDelayMs?: number;
  // The same during the first minute, the time a server takes to be replaced. Default 2_000.
  readonly firstMinuteMaxDelayMs?: number;
  // Multiplicative jitter half-width. Each scheduled delay is multiplied
  // by `1 + (random() * 2 - 1) * jitterRatio`. Default 0.3: a replaced server gets everybody back at once.
  // Set to 0 in tests for deterministic timing.
  readonly jitterRatio?: number;
  // Test injection. Default `setTimeout` / `clearTimeout` / `Math.random`.
  readonly setTimeoutFn?: ScheduleFn;
  readonly clearTimeoutFn?: CancelFn;
  readonly randomFn?: RandomFn;
}

interface ConnectArgs {
  readonly lobbyId: LobbyId;
  readonly sessionId: SessionId;
  readonly pseudonym: Pseudonym;
  readonly code?: string;
}

interface CellWrite {
  readonly row: number;
  readonly column: number;
  readonly letter: Parameters<GameClient['cellUpdate']>[2];
  readonly puzzleId?: string;
  // The grid on screen when it was typed; not sent.
  readonly shownPuzzleId?: string;
}

const cellKey = (row: number, column: number): string => `${row},${column}`;

const DEFAULT_MAX_ATTEMPTS = Number.POSITIVE_INFINITY;
const DEFAULT_BASE_DELAY_MS = 500;
const DEFAULT_MAX_DELAY_MS = 10_000;
const DEFAULT_FIRST_MINUTE_MAX_DELAY_MS = 2_000;
const FIRST_MINUTE_MS = 60_000;
const DEFAULT_JITTER_RATIO = 0.3;
const STABLE_MS = 3_000;

export function createReconnectingGameClient(
  options: ReconnectingGameClientOptions,
): GameClient {
  const inner = options.inner;
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS;
  const baseDelayMs = options.baseDelayMs ?? DEFAULT_BASE_DELAY_MS;
  const maxDelayMs = options.maxDelayMs ?? DEFAULT_MAX_DELAY_MS;
  const firstMinuteMaxDelayMs = Math.min(options.firstMinuteMaxDelayMs ?? DEFAULT_FIRST_MINUTE_MAX_DELAY_MS, maxDelayMs);
  const jitterRatio = options.jitterRatio ?? DEFAULT_JITTER_RATIO;
  const schedule: ScheduleFn = options.setTimeoutFn ?? ((h, d) => setTimeout(h, d));
  const cancel: CancelFn = options.clearTimeoutFn ?? ((h) => clearTimeout(h));
  const random: RandomFn = options.randomFn ?? (() => Math.random());

  let lastConnectArgs: ConnectArgs | null = null;
  let attempts = 0;
  let outageSince: number | null = null;
  let stableHandle: ReturnType<typeof setTimeout> | null = null;
  let delayHandle: ReturnType<typeof setTimeout> | null = null;
  let voluntaryClose = false;
  let started = false;
  // True while the instant post-drop attempt is in flight — suppresses every state emission (note 4).
  let silentAttempt = false;
  let lastInnerState: ConnectionState = 'disconnected';
  // True from the moment the socket reopens until the post-rejoin lobbyState replay lands, so writes made in that window queue instead of racing the flush.
  let awaitingReplay = false;
  // True until the first snapshot of each connection.
  let replayDue = false;
  // Outage write queue (note 5) — insertion-ordered, last write per cell.
  const pendingCellWrites = new Map<string, CellWrite>();
  // Written on the live socket, no echo yet (note 5).
  const unansweredCellWrites = new Map<string, CellWrite>();
  // What was sent to each cell without an answer, in order: the server may have kept any of it.
  const sentLetters = new Map<string, ReadonlyArray<string | null>>();
  // The last letter of each cell the server told us; null once erased.
  const serverLetters = new Map<string, string | null>();
  let currentPuzzleId: string | undefined;
  let lastFocus: Parameters<GameClient['cellFocus']> | null = null;

  // The race given up during an outage, sent after the rejoin if it is still the current one.
  let pendingGiveUp: string | null = null;

  let state: ConnectionState = 'disconnected';
  const eventHandlers = new Set<(event: GameEvent) => void>();
  const emit = (event: GameEvent) => {
    for (const h of [...eventHandlers]) h(event);
  };
  const subscribers = new Set<(s: ConnectionState) => void>();
  const setState = (next: ConnectionState) => {
    if (state === next) return;
    state = next;
    for (const h of [...subscribers]) h(next);
  };

  const clearPendingTimer = () => {
    if (delayHandle !== null) {
      cancel(delayHandle);
      delayHandle = null;
    }
  };

  const computeDelay = (attempt: number): number => {
    // attempt is 1-indexed; attempt 1 is instant, then exponential capped.
    if (attempt <= 1) return 0;
    const exp = baseDelayMs * 2 ** (attempt - 2);
    const inFirstMinute = outageSince != null && Date.now() - outageSince < FIRST_MINUTE_MS;
    const capped = Math.min(exp, inFirstMinute ? firstMinuteMaxDelayMs : maxDelayMs);
    if (jitterRatio === 0) return capped;
    const factor = 1 + (random() * 2 - 1) * jitterRatio;
    return Math.max(0, Math.round(capped * factor));
  };

  const tryReconnect = () => {
    if (voluntaryClose) return;
    if (lastConnectArgs == null) return;
    attempts += 1;
    const args = lastConnectArgs;
    // The inner's connect() emits 'connecting' synchronously, which our
    // own state observer below mirrors. We swallow the promise rejection
    // here — the rejection path will surface as the inner emitting
    // `'disconnected'`, which kicks the next attempt (or terminal
    // disconnected if attempts are exhausted).
    void inner.connect(args).catch(() => undefined);
  };

  const scheduleNextAttempt = () => {
    if (attempts >= maxAttempts) {
      // Exhausted — emit terminal disconnected and stop.
      setState('disconnected');
      return;
    }
    if (!silentAttempt) setState('reconnecting');
    const delay = computeDelay(attempts + 1);
    delayHandle = schedule(() => {
      delayHandle = null;
      tryReconnect();
    }, delay);
  };

  const giveUp = (puzzleId: string) => {
    try {
      inner.giveUp(puzzleId);
    } catch {
      pendingGiveUp = puzzleId;
    }
  };

  const send = (key: string, write: CellWrite) => {
    inner.cellUpdate(write.row, write.column, write.letter, write.puzzleId);
    unansweredCellWrites.delete(key);
    unansweredCellWrites.set(key, write);
    const sent = sentLetters.get(key) ?? [];
    if (sent.at(-1) !== write.letter) sentLetters.set(key, [...sent, write.letter]);
  };

  const flushPendingCellWrites = () => {
    for (const [key, write] of pendingCellWrites) {
      try {
        send(key, write);
        pendingCellWrites.delete(key);
      } catch {
        // Socket dropped mid-flush — keep the remainder for the next rejoin.
        return;
      }
    }
  };

  // What the socket took with it goes before what was typed since, and a cell typed again keeps only the latter.
  const queueUnanswered = () => {
    const typedSince = [...pendingCellWrites];
    pendingCellWrites.clear();
    for (const [key, write] of [...unansweredCellWrites, ...typedSince]) {
      pendingCellWrites.delete(key);
      pendingCellWrites.set(key, write);
    }
    unansweredCellWrites.clear();
  };

  const sentFromHere = (key: string, { letter, sessionId }: { letter: string; sessionId: SessionId }) =>
    sessionId === lastConnectArgs?.sessionId && sentLetters.get(key)?.includes(letter) === true;

  const settleWithReplay = (event: LobbyStateEvent) => {
    const { game } = event;
    // Another game may have started during the outage: its grid takes no letter of the former.
    for (const [key, write] of pendingCellWrites) {
      const grid = write.puzzleId ?? write.shownPuzzleId;
      if (grid != null && grid !== game?.puzzle.id) pendingCellWrites.delete(key);
    }
    // A race's first replay carries no letter (ADR-0133 §2), and nobody else writes in that grid.
    if (event.mode === 'RACE' || !game) return;
    const entries = new Map((game.entries ?? []).map((e) => [cellKey(e.row, e.column), e] as const));
    for (const [key, write] of pendingCellWrites) {
      const kept = entries.get(key);
      if ((kept?.letter ?? null) === write.letter) {
        pendingCellWrites.delete(key);
      } else if (kept && kept.letter !== serverLetters.get(key) && !sentFromHere(key, kept)) {
        pendingCellWrites.delete(key);
        const { row, column, letter, sessionId, writtenAt } = kept;
        emit({ type: 'cellUpdated', row, column, letter, sessionId, writtenAt });
      }
    }
  };

  const rememberReplay = ({ game }: LobbyStateEvent) => {
    currentPuzzleId = game?.puzzle.id;
    serverLetters.clear();
    for (const e of game?.entries ?? []) serverLetters.set(cellKey(e.row, e.column), e.letter);
  };

  const forgetGrid = () => {
    unansweredCellWrites.clear();
    sentLetters.clear();
    serverLetters.clear();
    lastFocus = null;
    currentPuzzleId = undefined;
  };

  const clearStableTimer = () => {
    if (stableHandle !== null) cancel(stableHandle);
    stableHandle = null;
  };

  const settleIn = () => {
    silentAttempt = false;
    setState('connected');
    clearStableTimer();
    stableHandle = schedule(() => {
      attempts = 0;
      outageSince = null;
    }, STABLE_MS);
  };

  // Timers sleep in a hidden tab, and a network that is back is worth trying at once.
  const retryNow = () => {
    if (delayHandle === null || document.visibilityState === 'hidden') return;
    clearPendingTimer();
    tryReconnect();
  };

  // Subscribed first, so every handler below hears of a frame after the queue has.
  inner.subscribe((event) => {
    if (event.type === 'cellUpdated') {
      const key = cellKey(event.row, event.column);
      serverLetters.set(key, event.letter);
      const mine = event.sessionId === lastConnectArgs?.sessionId;
      const sent = sentLetters.get(key) ?? [];
      const unanswered = mine ? sent.slice(sent.indexOf(event.letter) + 1) : sent;
      sentLetters.set(key, unanswered);
      // A letter of somebody else's is the later one: ours must not come back over it.
      if (!mine || unanswered.length === 0) unansweredCellWrites.delete(key);
      if (!mine) pendingCellWrites.delete(key);
      return;
    }
    if (event.type === 'gameStarted') {
      forgetGrid();
      currentPuzzleId = event.puzzle.id;
      return;
    }
    // As after a reload: whoever lost their seat comes back with who they are, never with the code they once had.
    if (event.type === 'seatGone') {
      if (lastConnectArgs) lastConnectArgs = { ...lastConnectArgs, code: undefined };
      return;
    }
    // A found cell takes no more letters, so a write there gets no echo.
    if (event.type === 'wordLocked') {
      for (const p of event.positions) unansweredCellWrites.delete(cellKey(p.row, p.column));
      return;
    }
    if (event.type !== 'lobbyState') return;
    if (lastInnerState !== 'connected') return;
    if (!replayDue) {
      rememberReplay(event);
      return;
    }
    replayDue = false;
    awaitingReplay = false;
    settleIn();
    settleWithReplay(event);
    for (const key of sentLetters.keys()) if (!pendingCellWrites.has(key) && !unansweredCellWrites.has(key)) sentLetters.delete(key);
    // Flush AFTER the replay, so that the stale snapshot is applied before our echoes arrive (note 5).
    flushPendingCellWrites();
    if (event.game?.puzzle.id !== currentPuzzleId) lastFocus = null;
    if (lastFocus && event.state === 'IN_PROGRESS') cellFocus(...lastFocus);
    rememberReplay(event);
    const givenUp = pendingGiveUp;
    pendingGiveUp = null;
    if (givenUp !== null && givenUp === event.game?.puzzle.id) giveUp(givenUp);
  });

  const cellFocus: GameClient['cellFocus'] = (row, column, direction) => {
    lastFocus = [row, column, direction];
    if (lastInnerState !== 'connected') return;
    try {
      inner.cellFocus(row, column, direction);
    } catch {
      // Ephemeral presence — a send racing the close is droppable.
    }
  };

  // Mirror the inner client's connection state into the wrapper's, with
  // the reconnect/exhaustion logic layered on top of `disconnected`.
  inner.subscribeConnectionState((innerState) => {
    lastInnerState = innerState;
    if (!started) {
      // Pre-connect priming call (the inner adapter primes synchronously
      // on subscribe). Don't overwrite the wrapper's `disconnected`
      // initial state with a duplicate value.
      return;
    }
    if (innerState === 'connected') {
      clearPendingTimer();
      awaitingReplay = pendingCellWrites.size > 0;
      replayDue = true;
      if (attempts === 0) setState('connected');
      return;
    }
    if (innerState === 'connecting') {
      // Either the user's initial connect() OR a scheduled retry attempt.
      if (!silentAttempt) setState('connecting');
      return;
    }
    clearStableTimer();
    queueUnanswered();
    outageSince ??= Date.now();
    // innerState === 'disconnected' (the bare adapter does not emit
    // 'reconnecting'; that variant is reserved for this wrapper).
    if (voluntaryClose) {
      setState('disconnected');
      return;
    }
    if (silentAttempt) {
      // The instant attempt failed — the outage becomes visible now.
      silentAttempt = false;
    } else if (attempts === 0 && state === 'connected') {
      // Fresh drop from an established connection — go silent (note 4).
      silentAttempt = true;
    }
    scheduleNextAttempt();
  });

  return {
    connect(args) {
      lastConnectArgs = args;
      voluntaryClose = false;
      attempts = 0;
      outageSince = null;
      silentAttempt = false;
      awaitingReplay = false;
      clearPendingTimer();
      started = true;
      window.addEventListener('online', retryNow);
      document.addEventListener('visibilitychange', retryNow);
      setState('connecting');
      return inner.connect(args);
    },

    disconnect() {
      voluntaryClose = true;
      window.removeEventListener('online', retryNow);
      document.removeEventListener('visibilitychange', retryNow);
      clearStableTimer();
      clearPendingTimer();
      pendingCellWrites.clear();
      forgetGrid();
      pendingGiveUp = null;
      awaitingReplay = false;
      inner.disconnect();
      // Defensive: ensure the wrapper's externally-visible state
      // matches even if the inner adapter does not emit 'disconnected'
      // for this clean shutdown.
      setState('disconnected');
    },

    joinLobby() { inner.joinLobby(); },
    renameSelf(pseudonym) { inner.renameSelf(pseudonym); },
    setGridConfig(config) { inner.setGridConfig(config); },
    setMode(mode) { inner.setMode(mode); },
    startGame() { inner.startGame(); },
    cellUpdate(row, column, letter, puzzleId) {
      const key = cellKey(row, column);
      const write = { row, column, letter, puzzleId, shownPuzzleId: currentPuzzleId };
      const enqueue = () => {
        // Re-insert so map order == order of LAST writes (LWW per cell).
        pendingCellWrites.delete(key);
        pendingCellWrites.set(key, write);
      };
      if (lastInnerState !== 'connected' || awaitingReplay) {
        enqueue();
        return;
      }
      try {
        send(key, write);
      } catch {
        enqueue();
      }
    },
    cellFocus,
    leaveLobby() { inner.leaveLobby(); },
    rotateCode() { inner.rotateCode(); },
    removePlayer(playerId) { inner.removePlayer(playerId); },
    rematch(puzzleId) { inner.rematch(puzzleId); },
    returnToSalon(puzzleId) { inner.returnToSalon(puzzleId); },
    giveUp,

    subscribe(handler: (event: GameEvent) => void): Unsubscribe {
      const unsubscribe = inner.subscribe(handler);
      eventHandlers.add(handler);
      return () => {
        unsubscribe();
        eventHandlers.delete(handler);
      };
    },

    subscribeDrops: (handler) => inner.subscribeDrops(handler),

    subscribeConnectionState(handler: (s: ConnectionState) => void): Unsubscribe {
      subscribers.add(handler);
      handler(state);
      return () => { subscribers.delete(handler); };
    },
  };
}
