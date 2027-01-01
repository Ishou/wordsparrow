import { shareOrCopyInviteUrl, type ShareInviteResult } from '@/ui/lib/shareInvite';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  type ConnectionState,
  type GameClient,
  type GameEvent,
} from '@/application/game';
import type { Position, Puzzle } from '@/domain';
import type {
  Letter,
  Lobby,
  LobbyId,
  LobbyMode,
  Player,
  PlayerId,
  Pseudonym,
  SessionId,
} from '@/domain/game';
import type { ToastOptions } from '@/ui/components/primitives';
import { t } from '@/ui/i18n';
import { type LobbyView, deriveDurationMs, ownState, reduceLobby, withOwnershipOf, withOwnTime } from './lobbyView';
import { useLobbySpeech } from './useLobbySpeech';
import { presenceEvents } from './presenceEvents';
import {
  type MultiAnnounceContext,
  gamePuzzleToPuzzle,
  multiAnnouncementFor,
} from './lobbyEvents';

export type { LobbyView } from './lobbyView';

// Seams injected so the hook is testable without infrastructure imports.
/** `other-browser`: the seat asks for a proof that another browser holds (ADR-0133 §7). */
export type JoinDenial = 'needs-code' | 'other-browser' | 'failed';

export interface LobbyConnectionArgs {
  readonly lobbyId: LobbyId;
  readonly initialLobby: Lobby;
  readonly gameClient: GameClient;
  readonly getSession: () => { readonly sessionId: SessionId; readonly pseudonym: Pseudonym };
  // ADR-0066 (e): account-scoped local identity (`auth.whoami.userId ?? sessionId`); membership / own-join / rename-confirm key on this, not `sessionId`.
  readonly currentPlayerId: PlayerId;
  readonly setPersistedPseudonym?: (pseudonym: Pseudonym) => void;
  readonly lobbyJoinCodeStash: {
    readonly read: (lobbyId: LobbyId) => string | null;
    readonly clear: (lobbyId: LobbyId) => void;
  };
  readonly readLobby?: () => Promise<Lobby>;
  readonly showToast: (toast: ToastOptions) => void;
  readonly dismissToast: () => void;
  readonly announce: (text: string) => void;
  readonly onJoinDenied: (why: JoinDenial) => void;
  /** Asks again who is playing, as a reload does. */
  readonly refreshIdentity?: () => void;
  /** Start of the race whose result this player went to see, away from a grid they may still finish. */
  readonly atResultsOf?: string | null;
  /** The finished grid is on screen: what the others play meanwhile is not told. */
  readonly lookingBack?: boolean;
}

// Returned by useLobbyConnection; consumed by both the prod route and v2 routes.
export interface LobbyConnection {
  readonly view: LobbyView;
  readonly connectionState: ConnectionState;
  /** In a grid, what the screen says of the connection itself: a toast would lie over the keys. */
  readonly connectionNotice: 'lost' | 'restored' | null;
  readonly pseudonymError: string | null;
  readonly joinDenied: JoinDenial | null;
  readonly joinConfirmed: boolean;
  // True once the server said the lobby no longer exists (404 protocol frame on rejoin) — the route renders the introuvable screen.
  readonly lobbyGone: boolean;
  // Rejoin denied after we HAD a seat (an account signed out, or the host removed the player) — routes to the page that says so.
  /** Every seat is taken: this player never got in. */
  readonly full: boolean;
  readonly evicted: boolean;
  /** This player has no seat any more, and coming back was refused; it wins over `evicted`. */
  readonly removed: boolean;
  readonly isStarting: boolean;
  readonly isRotating: boolean;
  // Local session identity — renderers mark the local row / gate owner controls without re-reading `getSession`.
  readonly sessionId: SessionId;
  // ADR-0066 (e): account-scoped local identity — renderers mark the "you" row by this.
  readonly currentPlayerId: PlayerId;
  // Derived render-ready values (memoised): UI-shape puzzle, initial entries seed, sessionId→Player lookup.
  readonly gridPuzzle: Puzzle | null;
  readonly initialEntries: ReadonlyArray<{ row: number; column: number; letter: string }>;
  readonly playersBySessionId: ReadonlyMap<SessionId, Player>;
  readonly actions: LobbyActions;
}

export interface LobbyActions {
  readonly rename: (pseudonym: Pseudonym) => void;
  readonly setGridConfig: (width: number, height: number) => void;
  readonly setMode: (mode: LobbyMode) => void;
  readonly start: () => void;
  readonly rotateCode: () => void;
  /** False when nothing could be sent. */
  readonly removePlayer: (playerId: PlayerId) => boolean;
  // Owner-only (ADR-0113), valid only from COMPLETED — server drives the actual restart / return.
  readonly rematch: () => void;
  readonly returnToSalon: () => void;
  readonly giveUp: () => void;
  // See ShareInviteResult (shareInvite.ts) for the gating rule; `null` when there's no code to share yet.
  readonly copyShareUrl: () => Promise<ShareInviteResult | null>;
  // Voluntary leave: frees the slot server-side. Navigation is the caller's concern — the hook owns no navigate seam.
  readonly leave: () => void;
  readonly clearPseudonymError: () => void;
  readonly closeModal: () => void;
  // `string | null` matches the Grid hook's report shape; normalised to uppercase so the `Letter` cast is sound.
  readonly cellUpdate: (row: number, column: number, letter: string | null) => void;
  // Position is the UI-shape `{ row, col }`; `null` means no cell focused.
  readonly cellFocus: (
    position: Position | null,
    direction: 'across' | 'down' | null,
  ) => void;
  // Stable registrars; the presence registrar replays the current snapshot synchronously before forwarding live frames.
  readonly subscribeToRemoteCellUpdates: (handler: (event: GameEvent) => void) => () => void;
  readonly subscribeToRemotePresence: (handler: (event: GameEvent) => void) => () => void;
}

// LobbyWebSocketRoute answers a rejoin against an unknown lobby with a protocol error frame carrying status 404 before closing the socket.
const isLobbyGoneFrame = (event: GameEvent): boolean =>
  event.type === 'error' &&
  event.errorType === 'https://bliss.example/errors/protocol' &&
  event.status === 404;

// Post-join, these denials mean that the seat is gone.
const isRejoinDenialFrame = (event: GameEvent): boolean =>
  event.type === 'error' &&
  (event.errorType === 'https://bliss.example/errors/wrong-code' ||
    event.errorType === 'https://bliss.example/errors/lobby-full');

const saidNowhere = () => {};

const RESTORED_MS = 3_000;
// A server being replaced is back before most players have stopped typing, and nothing they type is lost.
const QUIET_MS = 5_000;

export function useLobbyConnection(args: LobbyConnectionArgs): LobbyConnection {
  const {
    lobbyId,
    initialLobby,
    gameClient,
    getSession,
    currentPlayerId,
    setPersistedPseudonym,
    lobbyJoinCodeStash,
    readLobby,
    showToast,
    dismissToast,
    announce,
    onJoinDenied,
    refreshIdentity,
    atResultsOf = null,
    lookingBack = false,
  } = args;

  // Ref keeps the subscribe handler stable across re-renders.
  const refreshIdentityRef = useRef(refreshIdentity);
  refreshIdentityRef.current = refreshIdentity;
  const setPersistedPseudonymRef = useRef(setPersistedPseudonym);
  setPersistedPseudonymRef.current = setPersistedPseudonym;

  const [view, setView] = useState<LobbyView>(() => ({
    lobby: initialLobby,
    // Seed `durationMs` from the loader snapshot so the modal opens on a hard refresh into a COMPLETED lobby (no live `gameSolved` arrives in that path).
    durationMs: deriveDurationMs(null, initialLobby.state, initialLobby.game),
    modalDismissed: false,
  }));
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [connectionNotice, setConnectionNotice] = useState<LobbyConnection['connectionNotice']>(null);
  useEffect(() => {
    if (connectionNotice !== 'restored') return;
    const timer = setTimeout(() => setConnectionNotice(null), RESTORED_MS);
    return () => clearTimeout(timer);
  }, [connectionNotice]);
  // Inline pseudonym-rename error surfaced by the WaitingRoom editor.
  // The server emits an `invalid-pseudonym` error frame when the rename
  // payload fails the `Pseudonym` invariants (over MAX_LENGTH, empty,
  // leading/trailing whitespace). Stored here because (a) WaitingRoom is
  // intentionally pure and (b) a successful rename arriving as
  // `playerRenamed` clears the slate.
  const [pseudonymError, setPseudonymError] = useState<string | null>(null);
  const clearPseudonymError = useCallback(() => {
    setPseudonymError(null);
  }, []);
  // ADR-0027: when the server rejects the WS join with `wrong-code`
  // (no code or mismatched code on a new join), the route does NOT
  // mount the WaitingRoom — the un-authorised user lands on a
  // read-only-snapshot view with this banner asking the organiser
  // for the code. Already-joined sessions never raise this.
  const [joinDenied, setJoinDenied] = useState<JoinDenial | null>(null);
  const inRace = view.lobby.mode === 'RACE';
  const inRaceRef = useRef(inRace);
  inRaceRef.current = inRace;
  // Server-confirmed "this lobby no longer exists" — the only case that may claim the game is gone (honest 404, never a transient outage).
  const [lobbyGone, setLobbyGone] = useState(false);
  const [evicted, setEvicted] = useState(false);
  const [full, setFull] = useState(false);
  const [removed, setRemoved] = useState(false);
  // The seat may have moved with the player's account, so the reconnection gets one chance before anything is said.
  const returnRef = useRef<'unneeded' | 'due' | 'tried'>('unneeded');
  // ADR-0027: gate the WaitingRoom render on a confirmed join so a new
  // joiner whose code the server is about to reject doesn't see the
  // lobby contents (player list with the owner) flash before the
  // wrong-code banner takes over. Already-joined sessions (reconnect
  // path: playerId is already in the snapshot's player list) start
  // confirmed because the server's reconnect branch never fails.
  const [joinConfirmed, setJoinConfirmed] = useState<boolean>(() =>
    initialLobby.players.some((p) => p.playerId === currentPlayerId),
  );
  // currentPlayerId resolves async post-mount (AuthProvider's whoami()); re-check membership until it flips true so an already-joined authed deep-link doesn't strand on the placeholder.
  useEffect(() => {
    if (joinConfirmed) return;
    if (view.lobby.players.some((p) => p.playerId === currentPlayerId)) {
      setJoinConfirmed(true);
    }
  }, [joinConfirmed, view.lobby.players, currentPlayerId]);
  // Mirrored as a ref so the long-lived subscribe callback can branch
  // on whether the user has been admitted into the lobby yet — without
  // re-attaching the listener on every state change. Pre-join error
  // frames (e.g. `protocol` when the join hasn't completed) get a
  // different treatment than the same frame post-join.
  const joinConfirmedRef = useRef(joinConfirmed);
  joinConfirmedRef.current = joinConfirmed;
  // Mirrored as a ref so the long-lived subscribe callback reads the latest identity without re-attaching. AuthProvider resolves `currentPlayerId` async (sessionId → userId post-whoami); keeping it out of the effect deps avoids a spurious WS teardown + false "Connexion perdue" toast on authed deep-link.
  const currentPlayerIdRef = useRef(currentPlayerId);
  currentPlayerIdRef.current = currentPlayerId;
  // True between "Démarrer la partie" click and the server-side
  // confirmation. WaitingRoom uses the flag to disable the button and
  // flip the label to "Démarrage…" so the WS round-trip (frame →
  // server → broadcast) is not perceived as a dead click.
  const [isStarting, setIsStarting] = useState(false);
  // Mirrored as a ref so the long-lived `subscribe` callback (set up
  // once per `useEffect` run) can read the latest value without being
  // re-attached on every state flip. Used to disambiguate "the error
  // we just received likely killed the start-game flow" from "a stray
  // server error unrelated to the in-flight Start click".
  const isStartingRef = useRef(isStarting);
  isStartingRef.current = isStarting;
  // ADR-0029: rotation spinner; cleared in the subscribe handler below.
  const [isRotating, setIsRotating] = useState(false);
  // The game started before the last request was answered: whatever it asked for has no object any more.
  const overtakenRef = useRef(false);
  const preRotationCodeRef = useRef<string | null>(null);
  // Skip initial `connecting` — first `connected` arms the ref; only then do transient drops earn toast chrome.
  const hasConnectedRef = useRef(false);
  // One toast per LOST transition (ADR-0050 one-shot rule) — the retry loop's reconnecting/connecting churn stays silent.
  const connectionLostRef = useRef(false);
  const inGridRef = useRef(false);
  const lookingBackRef = useRef(lookingBack);
  lookingBackRef.current = lookingBack;
  const inGrid = !lookingBack && ownState(view.lobby, currentPlayerId) === 'IN_PROGRESS' && (atResultsOf === null || atResultsOf !== view.lobby.game?.startedAt);
  inGridRef.current = inGrid;
  // Terminal server verdict received — the teardown disconnect must not re-trigger the lost-toast.
  const terminalRef = useRef(false);
  // The good news comes where the bad one was.
  const lostInGridRef = useRef(false);
  const sayLost = useCallback(() => {
    if (terminalRef.current || connectionLostRef.current) return;
    connectionLostRef.current = true;
    lostInGridRef.current = inGridRef.current;
    if (inGridRef.current) {
      setConnectionNotice('lost');
      announce(t('lobby.toast.connectionLost'));
    } else {
      showToast({ text: t('lobby.toast.connectionLost'), tone: 'info', duration: null });
    }
  }, [announce, showToast]);
  const sayRestored = useCallback(() => {
    if (terminalRef.current || !connectionLostRef.current) return;
    connectionLostRef.current = false;
    if (lostInGridRef.current) {
      setConnectionNotice('restored');
      announce(t('lobby.toast.reconnected'));
    } else {
      // show() replaces the sticky lost-toast (single-slot) and auto-dismisses; Toast owns its own aria-live region.
      showToast({ text: t('lobby.toast.reconnected'), tone: 'info' });
    }
  }, [announce, showToast]);
  // Going between the grid and the result during an outage, a player still sees it.
  useEffect(() => {
    if (!connectionLostRef.current || terminalRef.current || lostInGridRef.current === inGrid) return;
    lostInGridRef.current = inGrid;
    setConnectionNotice(inGrid ? 'lost' : null);
    if (inGrid) dismissToast();
    else showToast({ text: t('lobby.toast.connectionLost'), tone: 'info', duration: null });
  }, [inGrid, dismissToast, showToast]);

  // The snapshot of a return does not tell that the host left for good during the cut.
  const ownershipEventsRef = useRef(0);
  const readLobbyRef = useRef(readLobby);
  readLobbyRef.current = readLobby;
  const viewRef = useRef(view);
  viewRef.current = view;
  const readOwnership = useCallback(() => {
    const before = ownershipEventsRef.current;
    readLobbyRef.current?.().then((read) => {
      if (before !== ownershipEventsRef.current || withOwnershipOf(viewRef.current, read) === viewRef.current) return;
      setView((current) => withOwnershipOf(current, read));
      // The grid says it itself.
      if (read.ownerless && !inGridRef.current) announce(t('v2.multiplayer.coop.ownerless'));
    }, () => {});
  }, [announce]);

  // Single side effect: connect on mount, disconnect on unmount.
  // `joinLobby` is auto-sent by the adapter inside `connect` (the
  // WebSocketGameClient sends the handshake on `onopen`), so the route
  // does not call `joinLobby()` again. Connect failures are non-fatal
  // because the `ConnectionBanner` surfaces transport health.
  useEffect(() => {
    const { sessionId, pseudonym } = getSession();
    const unsubscribeEvents = gameClient.subscribe((event) => {
      const receivedAt = Date.now();
      setView((current) => reduceLobby(current, event, receivedAt));
      if (event.type === 'ownershipChanged') ownershipEventsRef.current += 1;
      // A return quick enough to stay unseen changes no state; its first snapshot tells of it.
      if (event.type === 'lobbyState') sayRestored();
      // Surface `invalid-pseudonym` errors inline next to the editor;
      // clear the inline error once the server confirms the rename via
      // `playerRenamed` for the local session.
      if (event.type === 'error' &&
        event.errorType === 'https://bliss.example/errors/invalid-pseudonym') {
        setPseudonymError(t('v2.compte.name.invalid'));
      } else if (event.type === 'playerRenamed' && event.playerId === currentPlayerIdRef.current) {
        setPseudonymError(null);
        // Persist server-confirmed value; rejected pseudonym must never reach cache.
        setPersistedPseudonymRef.current?.(event.newPseudonym);
      }
      if (event.type === 'error' &&
        (event.errorType === 'https://bliss.example/errors/wrong-code' ||
          event.errorType === 'https://bliss.example/errors/session-secret-mismatch') &&
        !joinConfirmedRef.current) {
        // Pre-join denial: leave via the joinDenied effect so the lobby never reaches a non-member's DOM.
        setJoinDenied(event.errorType.endsWith('/wrong-code') ? 'needs-code' : 'other-browser');
        lobbyJoinCodeStash.clear(lobbyId);
      }
      // Every seat of a race asks for proof, one already held included; trying again would get the same answer.
      const raceIdentityRefused = inRaceRef.current && event.type === 'error' &&
        event.errorType === 'https://bliss.example/errors/session-secret-mismatch';
      if (raceIdentityRefused) {
        terminalRef.current = true;
        setJoinDenied('other-browser');
      }
      const noSeat = event.type === 'error' && event.errorType === 'https://bliss.example/errors/lobby-full' && !joinConfirmedRef.current;
      if (noSeat) {
        terminalRef.current = true;
        setFull(true);
      }
      const refused = isRejoinDenialFrame(event) && joinConfirmedRef.current;
      // Only a player with a seat is sent the lobby: the return worked, and the next one gets its own chance.
      if (event.type === 'lobbyState' && returnRef.current === 'tried') returnRef.current = 'unneeded';
      if (event.type === 'seatGone' && returnRef.current === 'unneeded') {
        returnRef.current = 'due';
        refreshIdentityRef.current?.();
      } else if ((event.type === 'seatGone' || refused) && returnRef.current === 'tried') {
        terminalRef.current = true;
        setRemoved(true);
      }
      // Refused after having had a seat: a page that says so, not a request for the code.
      if (refused && returnRef.current === 'unneeded') {
        terminalRef.current = true;
        setEvicted(true);
      }
      // Server-confirmed lobby-unknown (WS rejoin against a GC'd / wiped lobby) — the route swaps to the introuvable screen.
      if (isLobbyGoneFrame(event)) {
        terminalRef.current = true;
        setLobbyGone(true);
      }
      // `protocol` errors before the join completes mean the server
      // saw a client→server frame other than `joinLobby` first —
      // either a bug in our wire ordering or a stale frame from a
      // previous mount. The wire `detail` ("Envoyez une trame
      // 'joinLobby'…") is internal protocol language and never
      // surfaces to the user; we hand them a generic French message
      // and bounce to home. Post-join `protocol` errors fall through
      // to the normal toast path (e.g. a malformed cellUpdate would
      // earn an in-game toast rather than booting the user out).
      if (event.type === 'error' &&
        event.errorType === 'https://bliss.example/errors/protocol' &&
        !isLobbyGoneFrame(event) &&
        !joinConfirmedRef.current) {
        setJoinDenied('failed');
        lobbyJoinCodeStash.clear(lobbyId);
      }
      // First `playerJoined` for our own sessionId confirms the WS join
      // — flip on the WaitingRoom render. Clear the stash now that the
      // server has accepted us; future reconnects bypass the code.
      // (Reconnect path: sessionId already in the snapshot's player
      // list, handled at mount time via the initial-state computation
      // above.)
      if (event.type === 'playerJoined' && event.playerId === currentPlayerIdRef.current) {
        setJoinConfirmed(true);
        lobbyJoinCodeStash.clear(lobbyId);
      }
      // Clear the in-flight Start spinner once the server either
      // confirms the new game or rejects the request. `gameStarted`
      // also unmounts WaitingRoom, but resetting the flag is good
      // hygiene for any future code path that reuses the component
      // (e.g. a play-again flow that re-enters WAITING).
      if (event.type === 'gameStarted') overtakenRef.current = true;
      if (event.type === 'gameStarted' || event.type === 'error') {
        setIsStarting(false);
      }
      // Surface server `error` frames not handled inline (i.e. neither
      // `invalid-pseudonym` next-to-the-editor nor `wrong-code`
      // join-denied banner) via a toast. Before this, a failed
      // `startGame` (e.g. grid generation failed server-side) left
      // *no* visible chrome and was easy to mistake for the misleading
      // "Connexion perdue" banner that pops on a real transport drop.
      // The toast is intentionally less invasive than a banner: it
      // sits bottom-right, auto-dismisses, and does not push the lobby
      // content around.
      if (event.type === 'error') {
        // `invalid-pseudonym` renders next to the editor; the others
        // route through `setJoinDenied` and the redirect effect below
        // surfaces their own toast on the home page. Either way, this
        // generic toast path must not double-fire.
        const inlineHandled =
          event.errorType === 'https://bliss.example/errors/invalid-pseudonym' ||
          event.errorType === 'https://bliss.example/errors/wrong-code' ||
          raceIdentityRefused ||
          noSeat ||
          (overtakenRef.current && event.errorType === 'https://bliss.example/errors/invalid-state') ||
          isLobbyGoneFrame(event) ||
          refused ||
          (event.errorType === 'https://bliss.example/errors/protocol' &&
            !joinConfirmedRef.current);
        if (!inlineHandled) {
          showToast({
            text: messageForGameErrorEvent(event, { wasStarting: isStartingRef.current, inRace: inRaceRef.current }),
            tone: 'error',
          });
        }
      }
      // ADR-0029: clear the rotation spinner on the refreshed `lobbyState`
      // (new `code`) or on any server `error` (defensive, e.g. not-owner).
      if ((event.type === 'lobbyState'
          && preRotationCodeRef.current != null
          && event.code !== preRotationCodeRef.current)
        || event.type === 'error') {
        setIsRotating(false);
        preRotationCodeRef.current = null;
      }
    });
    let quiet: ReturnType<typeof setTimeout> | null = null;
    const unsubscribeConnection = gameClient.subscribeConnectionState((state) => {
      setConnectionState(state);
      if (terminalRef.current) return;
      // Toast is dispatched here, not in an effect, to fire in the same tick as the connection-state flip.
      if (state === 'connected') {
        if (quiet != null) clearTimeout(quiet);
        quiet = null;
        sayRestored();
        if (hasConnectedRef.current) readOwnership();
        hasConnectedRef.current = true;
        return;
      }
      if (!hasConnectedRef.current || connectionLostRef.current) return;
      quiet ??= setTimeout(sayLost, QUIET_MS);
    });
    const unsubscribeDrops = gameClient.subscribeDrops(() => {
      if (returnRef.current === 'due') returnRef.current = 'tried';
      // Whatever was asked for went with the connection.
      setIsStarting(false);
      setIsRotating(false);
    });
    // ADR-0027: read the code stash the navigation populated. Read is
    // non-destructive so React StrictMode's mount-unmount-remount
    // cycle doesn't drain the stash on the first mount and starve the
    // second of its code. The stash is cleared on either confirmed
    // join (`playerJoined` for our sessionId) or wrong-code rejection
    // — see the subscribe handler above.
    const code = lobbyJoinCodeStash.read(lobbyId) ?? undefined;
    void gameClient.connect({ lobbyId, sessionId, pseudonym, code }).catch(() => {});
    return () => {
      unsubscribeEvents();
      unsubscribeConnection();
      unsubscribeDrops();
      if (quiet != null) clearTimeout(quiet);
      // It lasts until the return, which nobody will tell of any more.
      if (connectionLostRef.current && !lostInGridRef.current) dismissToast();
      gameClient.disconnect();
    };
  }, [gameClient, lobbyId, getSession, lobbyJoinCodeStash, showToast, dismissToast, sayLost, sayRestored, readOwnership]);

  // Terminal server verdict (lobby gone / seat lost / no seat left): stop retrying and drop the now-wrong reconnection toast.
  useEffect(() => {
    if (!lobbyGone && !evicted && !full && !removed) return;
    dismissToast();
    gameClient.disconnect();
  }, [lobbyGone, evicted, full, removed, gameClient, dismissToast]);

  // Bounce the user back to Accueil with an error toast when the WS
  // join was denied (wrong code, pre-join protocol error, etc.). The
  // redirect plus the gated render ensures the lobby content never
  // reaches a non-member's DOM.
  useEffect(() => {
    if (joinDenied != null) onJoinDenied(joinDenied);
  }, [joinDenied, onJoinDenied]);

  const { sessionId } = getSession();
  const lobby = view.lobby;

  // Announce multiplayer events to screen readers. Lives parallel to
  // the reducer subscription above so the announce path is independent
  // of the state-folding path. Local user's own join/leave events are
  // filtered by `multiAnnouncementFor` (returning null = no announce).
  const pseudonymByPlayerId = useMemo(() => new Map(lobby.players.map((p) => [p.playerId, p.pseudonym] as const)), [lobby.players]);
  useEffect(() => {
    const ctx: MultiAnnounceContext = { localPlayerId: currentPlayerId, inRace, pseudonymByPlayerId };
    const unsubscribe = gameClient.subscribe((event) => {
      const text = multiAnnouncementFor(event, ctx);
      if (text != null && !(event.type === 'gameStarted' && lookingBackRef.current)) announce(text);
    });
    return unsubscribe;
  }, [gameClient, currentPlayerId, inRace, pseudonymByPlayerId, announce]);

  // Unlike a letter, a button's request is not kept for later: without a connection it fails, and that is said at once.
  const ask = useCallback((send: () => void): boolean => {
    try {
      overtakenRef.current = false;
      send();
      return true;
    } catch {
      sayLost();
      return false;
    }
  }, [sayLost]);

  const rename = useCallback((newPseudonym: Pseudonym) => {
    // Server is authoritative; let playerRenamed persist to localStorage.
    ask(() => gameClient.renameSelf(newPseudonym));
  }, [ask, gameClient]);

  const setGridConfig = useCallback((width: number, height: number) => {
    ask(() => gameClient.setGridConfig({ width, height }));
  }, [ask, gameClient]);

  const setMode = useCallback((mode: LobbyMode) => void ask(() => gameClient.setMode(mode)), [ask, gameClient]);

  const start = useCallback(() => {
    // Optimistic flip to the loading state — cleared either when the
    // server's `gameStarted` event arrives (via the subscribe handler)
    // or when an `error` frame surfaces a server-side rejection.
    setIsStarting(ask(() => gameClient.startGame()));
  }, [ask, gameClient]);

  // ADR-0029: dispatch rotation; stash the pre-click code so the
  // subscribe handler can detect the refreshed snapshot.
  const rotateCode = useCallback(() => {
    preRotationCodeRef.current = view.lobby.code ?? null;
    setIsRotating(ask(() => gameClient.rotateCode()));
  }, [ask, gameClient, view.lobby.code]);

  const removePlayer = useCallback((playerId: PlayerId) => ask(() => gameClient.removePlayer(playerId)), [ask, gameClient]);

  // ADR-0027: the address-bar URL is `/lobby/$lobbyId` and is NEVER a
  // share token (a viewer copying it cannot join — the WS rejects on
  // missing code). The share button copies a `/join/$code` link
  // instead; recipients clicking it land on the lobby with the code
  // already stashed, and the URL replaces back to `/lobby/$lobbyId`.
  const lobbyCode = lobby.code;
  const copyShareUrl = useCallback(async (): Promise<ShareInviteResult | null> => {
    if (lobbyCode == null) return null;
    const shareUrl = `${window.location.origin}/join/${lobbyCode}`;
    return shareOrCopyInviteUrl(shareUrl);
  }, [lobbyCode]);

  const leave = useCallback(() => {
    try {
      gameClient.leaveLobby();
    } catch {
      // The player goes home all the same, where a message about the connection would stay for good.
    }
  }, [gameClient]);

  const racePuzzleId = inRace ? lobby.game?.puzzle.id : undefined;
  const rematch = useCallback(() => {
    setIsStarting(ask(() => gameClient.rematch(racePuzzleId)));
  }, [ask, gameClient, racePuzzleId]);

  const returnToSalon = useCallback(() => {
    ask(() => gameClient.returnToSalon(racePuzzleId));
  }, [ask, gameClient, racePuzzleId]);

  const giveUp = useCallback(() => {
    overtakenRef.current = false;
    if (racePuzzleId !== undefined) gameClient.giveUp(racePuzzleId);
  }, [gameClient, racePuzzleId]);

  const cellUpdate = useCallback((row: number, col: number, letter: string | null) => {
    // The Grid hook reports `string | null`; `cellUpdate` expects
    // `Letter | null`. The hook normalizes to a single uppercase letter
    // before firing `onCellChange` (see `useGridNavigation.handleInput`),
    // so the cast is sound — branded types only narrow at compile time.
    gameClient.cellUpdate(row, col, letter as Letter | null, racePuzzleId);
  }, [gameClient, racePuzzleId]);

  // Stable subscribe registrar for `Grid`'s `subscribeToRemoteCellUpdates`
  // prop. Filtering to `cellUpdated` lives inside Grid, so we hand it the
  // raw subscribe and let it discriminate.
  const subscribeToRemoteCellUpdates = useCallback(
    (handler: (event: GameEvent) => void) => gameClient.subscribe(handler),
    [gameClient],
  );

  // Local-user focus → outbound `cellFocus` frame. The hook fires this
  // synchronously on every focused-cell / direction transition; the
  // adapter's 200 ms debounce collapses bursts. `null` position means
  // the player has no cell focused. Stable reference so the hook's
  // option-stash ref doesn't churn.
  const cellFocus = useCallback(
    (position: Position | null, direction: 'across' | 'down' | null) => {
      gameClient.cellFocus(position?.row ?? null, position?.col ?? null, direction);
    },
    [gameClient],
  );

  const snapshotRef = useRef<Lobby>(initialLobby);
  useEffect(() => {
    snapshotRef.current = view.lobby;
  }, [view.lobby]);

  // Replays the snapshot to each new subscriber, then after every fresh one, so a late overlay starts from the current state.
  const subscribeToRemotePresence = useCallback(
    (handler: (event: GameEvent) => void) => {
      const replay = (players: Lobby['players'], game: Lobby['game']) =>
        presenceEvents(players, game?.presence ?? [], sessionId).forEach(handler);
      replay(snapshotRef.current.players, snapshotRef.current.game);
      return gameClient.subscribe((event) => {
        handler(event);
        if (event.type === 'lobbyState') replay(event.players, event.game);
      });
    },
    [gameClient, sessionId],
  );

  const closeModal = useCallback(() => {
    setView((current) => ({ ...current, modalDismissed: true }));
  }, []);

  // `GamePuzzle` (game/) ↔ `Puzzle` (puzzle/) shapes diverge; map at the
  // hook boundary so each context stays faithful to its wire shape.
  // Memoized on the puzzle ref so a steady-state render does not rebuild
  // the cell array.
  const gamePuzzle = lobby.game?.puzzle ?? null;
  const gridPuzzle = useMemo<Puzzle | null>(
    () => (gamePuzzle ? gamePuzzleToPuzzle(gamePuzzle) : null),
    [gamePuzzle],
  );
  useLobbySpeech(gameClient, { localPlayerId: currentPlayerId, inRace, pseudonymByPlayerId, puzzle: gridPuzzle, lockedPositions: lobby.game?.lockedPositions, announce: lookingBack ? saidNowhere : announce });
  // Stable reference for `Grid.initialEntries`: only re-computed when the
  // domain `entries` array reference changes (i.e. on `lobbyState` after
  // reconnect or on the loader's REST snapshot). The reducer leaves
  // `gameSession` untouched on `cellUpdated`, so the array stays stable
  // across keystrokes and a player's local typing is not wiped on every
  // re-render.
  const initialEntries = useMemo(
    () =>
      lobby.game?.entries.map((e) => ({
        row: e.row,
        column: e.column,
        letter: e.letter,
      })) ?? [],
    [lobby.game?.entries],
  );

  // Lookup table for the `<PresenceOverlay>` chip text. Re-derived only
  // when the players list reference changes (i.e. on join / leave /
  // rename). Keyed by sessionId because the overlay sees presences
  // identified by sessionId, not by index.
  const playersBySessionId = useMemo<ReadonlyMap<SessionId, Player>>(
    () => new Map(lobby.players.map((p) => [p.sessionId, p])),
    [lobby.players],
  );

  const actions = useMemo<LobbyActions>(
    () => ({
      rename,
      setGridConfig,
      setMode,
      start,
      rotateCode,
      removePlayer,
      rematch,
      returnToSalon,
      giveUp,
      copyShareUrl,
      leave,
      clearPseudonymError,
      closeModal,
      cellUpdate,
      cellFocus,
      subscribeToRemoteCellUpdates,
      subscribeToRemotePresence,
    }),
    [
      rename,
      setGridConfig,
      setMode,
      start,
      rotateCode,
      removePlayer,
      rematch,
      returnToSalon,
      giveUp,
      copyShareUrl,
      leave,
      clearPseudonymError,
      closeModal,
      cellUpdate,
      cellFocus,
      subscribeToRemoteCellUpdates,
      subscribeToRemotePresence,
    ],
  );

  const ownView = useMemo(() => withOwnTime(view, currentPlayerId), [view, currentPlayerId]);

  return {
    view: ownView,
    connectionState,
    connectionNotice,
    pseudonymError,
    joinDenied,
    joinConfirmed,
    lobbyGone,
    evicted,
    full,
    removed,
    isStarting,
    isRotating,
    sessionId,
    currentPlayerId,
    gridPuzzle,
    initialEntries,
    playersBySessionId,
    actions,
  };
}

/** Its `title` and `detail` are written for developers and never shown: the type says enough. */
export function messageForGameErrorEvent({ errorType }: { readonly errorType: string }, context: { readonly wasStarting: boolean; readonly inRace: boolean }): string {
  const type = errorType.slice(errorType.lastIndexOf('/') + 1);
  if (type === 'not-owner') return t('lobby.error.notHost');
  if (type === 'session-secret-mismatch') return t('lobby.error.otherBrowser');
  if (!context.wasStarting) return t('lobby.error.generic');
  return t(type === 'invalid-state' && context.inRace ? 'lobby.error.raceNeedsTwo' : 'lobby.error.cannotStart');
}
