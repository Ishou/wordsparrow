import type { GameEvent } from '@/application/game';
import type {
  GameSession,
  Instant,
  Lobby,
  LobbyLifecycleState,
  LockedCell,
  Player,
  PlayerId,
  Pseudonym,
  SessionId,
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
}

// Fallback for the reload-after-completion path: derive `durationMs` from `completedAt − startedAt` when no live `gameSolved` reaches this client; live event still wins (returns `current` when set).
export function deriveDurationMs(
  current: number | null,
  state: LobbyLifecycleState,
  game: GameSession | null,
): number | null {
  if (current !== null) return current;
  if (state !== 'COMPLETED' || !game || game.completedAt == null) return current;
  const startedMs = Date.parse(game.startedAt);
  const completedMs = Date.parse(game.completedAt);
  if (!Number.isFinite(startedMs) || !Number.isFinite(completedMs)) return current;
  const diff = completedMs - startedMs;
  return diff >= 0 ? diff : 0;
}

// Folds a server→client `GameEvent` into the locally-cached `LobbyView`.
// Membership events update `lobby.players`; `gameStarted` flips the
// state to `IN_PROGRESS` and embeds the `GameSession`; `gameSolved`
// flips to `COMPLETED` and stashes the authoritative server-emitted
// `durationMs` so `Timer` can freeze and `EndGameModal` can display it.
// `cellUpdated` is consumed directly by `Grid`'s
// `subscribeToRemoteCellUpdates` — the reducer leaves it untouched so
// no React render is triggered per keystroke (ADR-0002 §4).
export function reduceLobby(current: LobbyView, event: GameEvent): LobbyView {
  switch (event.type) {
    case 'lobbyState': {
      // `code` is first-class on the snapshot. `durationMs` is filled from the snapshot only when no live `gameSolved` has populated it yet (reload-into-COMPLETED path); see `deriveDurationMs`.
      const derivedDurationMs = deriveDurationMs(current.durationMs, event.state, event.game);
      const held = current.lobby.game?.puzzle;
      // A grid never changes under its id, and the board takes a new object for another grid.
      const game = event.game && held?.id === event.game.puzzle.id ? { ...event.game, puzzle: held } : event.game;
      return {
        ...current,
        lobby: {
          players: event.players, ownerSessionId: event.ownerSessionId,
          state: event.state, gridConfig: event.gridConfig, game,
          code: event.code,
          // ADR-0098: the WS snapshot carries no ownerless flag — preserve the REST loader's value so a reload-into-ownerless keeps the claim banner.
          ...(current.lobby.ownerless ? { ownerless: true } : {}),
        },
        durationMs: derivedDurationMs,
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
    case 'gameStarted':
      return {
        ...current,
        durationMs: null,
        lobby: {
          ...current.lobby,
          state: 'IN_PROGRESS',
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
      return {
        ...current,
        lobby: {
          ...current.lobby,
          state: 'COMPLETED',
          // The letters typed live never reach this state, so the finished grid comes with the event.
          ...(game != null ? { game: { ...game, completedAt, entries: event.finalEntries?.length ? event.finalEntries : game.entries } } : {}),
        },
        durationMs: event.durationMs,
        modalDismissed: false,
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
