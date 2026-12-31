import type { GameEvent } from '@/application/game';
import {
  isAway,
  isRaceOver,
  type GameSession,
  type Instant,
  type Lobby,
  type LobbyLifecycleState,
  type LockedCell,
  type Player,
  type PlayerId,
  type Pseudonym,
  type Race,
  type RaceStanding,
  type SessionId,
} from '@/domain/game';

// Rejoin snapshot may momentarily omit the local seat (ADR-0018 §5); synthesize it so the pseudonym never blanks. ADR-0066 (e): dedupe on the account-scoped `playerId`.
export function withLocalPlayer(
  players: readonly Player[],
  playerId: PlayerId,
  sessionId: SessionId,
  pseudonym: Pseudonym,
): readonly Player[] {
  if (players.some((p) => p.playerId === playerId)) return players;
  return [...players, { playerId, sessionId, pseudonym, joinedAt: '' as Instant }];
}

// Internal lobby state — the route-local snapshot the reducer folds
// events into. Wraps the domain `Lobby` and adds two integration-only
// fields (`durationMs`, `modalDismissed`) that no other layer needs:
// `durationMs` arrives in `gameSolved` and is consumed by `Timer` /
// `EndGameModal` only; `modalDismissed` is local UI state for the
// close-without-leaving-the-page flow. Keeping them off the domain
// `Lobby` keeps `domain/game/types.ts` aligned with the wire schema.
export interface LobbyView {
  readonly lobby: Lobby;
  readonly durationMs: number | null;
  readonly modalDismissed: boolean;
  /** In a race, how far this device's clock is ahead of the server's: measured at a start, else bounded so that no wait exceeds the countdown. */
  readonly clockOffsetMs?: number;
  /** The race before this one was cut short, which only its host can do. */
  readonly raceSkipped?: boolean;
}

/** A race starts this long after `gameStarted` is sent; its `startedAt` is that instant. */
export const RACE_COUNTDOWN_MS = 3_000;
const latestOffset = ({ startedAt }: { readonly startedAt: Instant }, receivedAt: number): number => receivedAt + RACE_COUNTDOWN_MS - Date.parse(startedAt);

// Fallback for the reload-after-completion path: derive `durationMs` from `completedAt − startedAt` when no live `gameSolved` reaches this client; live event still wins (returns `current` when set).
export function deriveDurationMs(
  current: number | null,
  state: LobbyLifecycleState,
  game: GameSession | null,
): number | null {
  if (current !== null) return current;
  // In a race `completedAt` is the winner's time; this player's own comes with `withOwnTime`.
  if (state !== 'COMPLETED' || !game || game.race || game.completedAt == null) return current;
  const startedMs = Date.parse(game.startedAt);
  const completedMs = Date.parse(game.completedAt);
  if (!Number.isFinite(startedMs) || !Number.isFinite(completedMs)) return current;
  const diff = completedMs - startedMs;
  return diff >= 0 ? diff : 0;
}

/** Whose game it is. An account may play from another device than the one that holds its seat. */
export function hostOf({ players, ownerSessionId, ownerUserId, ownerless }: Lobby): Player | undefined {
  if (ownerless) return undefined;
  return players.find((p) => (ownerUserId === undefined ? p.sessionId === ownerSessionId : p.playerId === ownerUserId));
}

/** As the server decides (ADR-0098): the account that owns the game, or its guest; one who gave it up and came back is no host. */
export function isHostOf(lobby: Lobby, sessionId: SessionId, playerId: PlayerId): boolean {
  const { ownerSessionId, ownerUserId, ownerless } = lobby;
  if (ownerless) return sessionId === ownerSessionId && (playerId as string) === sessionId;
  const owner = ownerUserId ?? hostOf(lobby)?.playerId;
  return owner === undefined ? sessionId === ownerSessionId : playerId === owner;
}

export function standingOf(race: Race | undefined, playerId: PlayerId): RaceStanding | undefined {
  return race?.standings.find((standing) => standing.playerId === playerId);
}

/** Where the game is for this player: a race goes on, once won, for one who has not finished, and stops at once for one who gives up. */
export function ownState({ state, game }: Lobby, playerId: PlayerId): LobbyLifecycleState {
  const mine = standingOf(game?.race, playerId);
  if (mine?.gaveUp) return 'COMPLETED';
  return state === 'COMPLETED' && mine?.rank === null ? 'IN_PROGRESS' : state;
}

/** Who owns the game, as just read: a snapshot does not tell that its host left for good. */
export function withOwnershipOf(current: LobbyView, { ownerSessionId, ownerless = false }: Lobby): LobbyView {
  const { lobby } = current;
  if (ownerSessionId !== lobby.ownerSessionId || ownerless === (lobby.ownerless ?? false)) return current;
  return { ...current, lobby: { ...lobby, ownerless, ownerUserId: undefined } };
}

/** A race starts with this player and another one there (ADR-0133). The waiting room tells who is absent. The standings tell only the absence of those who still race: a cut connection tells it of the others. */
export function mayStartRace(players: readonly Player[], me: PlayerId, race: Race | undefined, peers: ReadonlyMap<SessionId, { readonly connectionLost: boolean }>): boolean {
  return race?.nextStartAt != null || players.some(({ playerId, sessionId, absent }) => {
    const theirs = standingOf(race, playerId);
    return playerId !== me && !absent && !(theirs && isAway(theirs)) && !peers.get(sessionId)?.connectionLost;
  });
}

/** In a race, the time is this player's own, found again after a reload; null while they have not finished. */
export function withOwnTime(view: LobbyView, playerId: PlayerId): LobbyView {
  const { game } = view.lobby;
  const finishedAt = standingOf(game?.race, playerId)?.finishedAt;
  if (view.durationMs !== null || !game || finishedAt == null) return view;
  return { ...view, durationMs: Math.max(0, Date.parse(finishedAt) - Date.parse(game.startedAt)) };
}

// In a race, the snapshot sent before `joinLobby` is answered holds no letter: it erases nothing.
function ownGrid(held: GameSession, received: GameSession): Pick<GameSession, 'entries' | 'lockedPositions'> {
  return {
    entries: received.entries?.length ? received.entries : held.entries,
    lockedPositions: received.lockedPositions?.length ? received.lockedPositions : held.lockedPositions,
  };
}

// Folds a server→client `GameEvent` into the locally-cached `LobbyView`.
// Membership events update `lobby.players`; `gameStarted` flips the
// state to `IN_PROGRESS` and embeds the `GameSession`; `gameSolved`
// flips to `COMPLETED` and stashes the authoritative server-emitted
// `durationMs` so `Timer` can freeze and `EndGameModal` can display it.
// `cellUpdated` is consumed directly by `Grid`'s
// `subscribeToRemoteCellUpdates` — the reducer leaves it untouched so
// no React render is triggered per keystroke (ADR-0002 §4).
export function reduceLobby(current: LobbyView, event: GameEvent, receivedAt: number = Date.now()): LobbyView {
  switch (event.type) {
    case 'lobbyState': {
      // The first snapshot of a connection may come without the code, which the page then keeps. `durationMs` is filled from the snapshot only when no live `gameSolved` has populated it yet (reload-into-COMPLETED path); see `deriveDurationMs`.
      const held = current.lobby.game;
      const sameGrid = event.game != null && held?.puzzle.id === event.game.puzzle.id;
      const inRace = event.mode === 'RACE';
      const derivedDurationMs = deriveDurationMs(inRace && !sameGrid ? null : current.durationMs, event.state, event.game);
      // A grid never changes under its id, and the board takes a new object for another grid.
      const game = sameGrid ? { ...event.game, puzzle: held.puzzle, ...(inRace ? ownGrid(held, event.game) : {}) } : event.game;
      return {
        ...current,
        lobby: {
          players: event.players, ownerSessionId: event.ownerSessionId,
          state: event.state, mode: event.mode, gridConfig: event.gridConfig, game,
          code: event.code ?? current.lobby.code,
          // ADR-0098: the WS snapshot carries no ownerless flag; another owner in it tells of a claim made while this client was away.
          ...(current.lobby.ownerless && event.ownerSessionId === current.lobby.ownerSessionId ? { ownerless: true } : {}),
        },
        durationMs: derivedDurationMs,
        ...(inRace && event.game ? { clockOffsetMs: Math.min(current.clockOffsetMs ?? 0, latestOffset(event.game, receivedAt)) } : {}),
      };
    }
    case 'playerJoined':
      // ADR-0066 (e): idempotent upsert on `playerId` — a second device of the same account maps to the same key (no duplicate row).
      if (current.lobby.players.some((p) => p.playerId === event.playerId)) return current;
      return {
        ...current,
        lobby: {
          ...current.lobby,
          players: [...current.lobby.players, {
            playerId: event.playerId, sessionId: event.sessionId,
            pseudonym: event.pseudonym, joinedAt: event.joinedAt, seat: event.seat,
          }],
        },
      };
    case 'playerLeft':
      return {
        ...current,
        lobby: {
          ...current.lobby,
          players: current.lobby.players.filter((p) => p.playerId !== event.playerId),
        },
      };
    case 'playerRenamed':
      return {
        ...current,
        lobby: {
          ...current.lobby,
          players: current.lobby.players.map((p) =>
            p.playerId === event.playerId ? { ...p, pseudonym: event.newPseudonym } : p,
          ),
        },
      };
    case 'ownershipChanged':
      return {
        ...current,
        lobby: {
          ...current.lobby,
          ownerSessionId: event.newOwnerSessionId ?? current.lobby.ownerSessionId,
          ownerless: event.newOwnerSessionId === null,
          ownerUserId: event.newOwnerUserId ?? undefined,
        },
      };
    case 'gameStarted': {
      const { state, game } = current.lobby;
      return {
        ...current,
        durationMs: null,
        raceSkipped: game?.race !== undefined && !isRaceOver(state, game.race),
        ...(current.lobby.mode === 'RACE' ? { clockOffsetMs: latestOffset(event, receivedAt) } : {}),
        lobby: {
          ...current.lobby,
          state: 'IN_PROGRESS',
          // Told in the waiting room alone: kept, it would outlast the player's return.
          players: current.lobby.players.map((player) => ({ ...player, absent: undefined })),
          // Fresh game = no entries yet. The list grows as `cellUpdated`
          // frames arrive (and any reconnect-time `lobbyState` snapshot
          // carries the authoritative server-side set). Same posture for
          // `lockedPositions`: empty until the first correct word fills.
          game: {
            puzzle: event.puzzle,
            entries: [],
            lockedPositions: [],
            startedAt: event.startedAt,
            completedAt: null,
          },
        },
      };
    }
    case 'wordLocked': {
      // Append the just-locked positions to the cumulative set on the
      // active session. Dedupe so a stray duplicate from a server
      // re-broadcast never inflates the array (the `validatedPositions`
      // memo is keyed by string already, but keeping the source-of-truth
      // unique is still cheaper than keeping it dirty).
      const game = current.lobby.game;
      if (!game) return current;
      const seen = new Set<string>();
      const merged: LockedCell[] = [];
      // `?? []`: backend omits this field when empty due to
      // kotlinx-serialization `encodeDefaults=false`. Guard kept as
      // defense-in-depth against future schema drift.
      for (const p of game.lockedPositions ?? []) {
        const key = `${p.row},${p.column}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push(p);
      }
      // ADR-0086: first-writer-wins — dedup keeps the existing owner on crossing cells.
      for (const p of event.positions) {
        const key = `${p.row},${p.column}`;
        if (seen.has(key)) continue;
        seen.add(key);
        merged.push({ row: p.row, column: p.column, lockedBy: event.lockedBy });
      }
      return {
        ...current,
        lobby: {
          ...current.lobby,
          game: { ...game, lockedPositions: merged },
        },
      };
    }
    case 'gameSolved': {
      const game = current.lobby.game;
      // ADR-0113: the win-screen rematch countdown seeds off `completedAt`, but the live `gameSolved` frame carries only `durationMs` — derive the instant from `startedAt + durationMs`.
      const completedAt =
        game != null && Number.isFinite(Date.parse(game.startedAt))
          ? (new Date(Date.parse(game.startedAt) + event.durationMs).toISOString() as Instant)
          : null;
      const wonAt = current.lobby.mode === 'RACE' ? game?.completedAt : null;
      return {
        ...current,
        lobby: {
          ...current.lobby,
          state: 'COMPLETED',
          // The letters typed live never reach this state, so the finished grid comes with the event.
          ...(game != null ? { game: { ...game, completedAt: wonAt ?? completedAt, entries: event.finalEntries?.length ? event.finalEntries : game.entries } } : {}),
        },
        durationMs: event.durationMs,
        modalDismissed: false,
      };
    }
    case 'raceState': {
      const { game, state } = current.lobby;
      if (!game) return current;
      // The others are told of a win by its rank alone.
      const winner = event.race.standings.find((standing) => standing.rank != null);
      return {
        ...current,
        lobby: {
          ...current.lobby,
          state: winner ? 'COMPLETED' : state,
          game: { ...game, race: event.race, completedAt: game.completedAt ?? winner?.finishedAt ?? null },
        },
      };
    }
    default:
      // `cellUpdated`, `presenceUpdated`, and `error` frames do not
      // change route-level state. Presence is overlay-only — the
      // overlay manages its own per-session map directly off the
      // event stream (see `subscribeToRemotePresence` above).
      return current;
  }
}
