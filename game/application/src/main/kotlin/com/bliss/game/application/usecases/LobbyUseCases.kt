package com.bliss.game.application.usecases

import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.ClaimOutcome
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RelinquishOutcome
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.analytics.AnalyticsEvent
import com.bliss.game.domain.canEndRace
import com.bliss.game.domain.heldFrom
import com.bliss.game.domain.heldOnlyBy
import com.bliss.game.domain.wordPositions
import org.slf4j.Logger
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant
import java.util.UUID

internal fun GridConfig.toLabel(): String = "${width}x$height"

/**
 * Shared collision-bounded `LobbyCode` minter — used by
 * [CreateLobbyUseCase] and [RotateLobbyCodeUseCase]. 32^6 keyspace makes
 * collisions vanishingly unlikely; the bounded retry fails loudly on a
 * future volume regression instead of returning a duplicate code. Same
 * TOCTOU caveat as elsewhere — Postgres `UNIQUE (code)` will tighten it.
 */
private const val MAX_CODE_MINT_ATTEMPTS = 8

private suspend fun mintUniqueCode(repo: LobbyRepository): LobbyCode {
    repeat(MAX_CODE_MINT_ATTEMPTS) {
        val candidate = LobbyCode.generate()
        if (repo.findByCode(candidate) == null) return candidate
    }
    error(
        "LobbyCode mint exhausted $MAX_CODE_MINT_ATTEMPTS attempts - keyspace saturation or a generator bug; investigate before retrying.",
    )
}

/**
 * Bootstraps a new lobby in WAITING with the calling player as owner. Active-game quota by tier
 * (ADR-0083 + ADR-0098 §1): [ownerUserId]'s existing active (WAITING or IN_PROGRESS) owned game is
 * reopened unless [hostUnlimited]; race-freedom depends on the api edge calling this inside
 * `withUserLock(ownerUserId)`.
 */
class CreateLobbyUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val defaultGridConfig: GridConfig = GridConfig(28, 20),
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        ownerSessionId: SessionId,
        ownerPseudonym: Pseudonym,
        ownerUserId: UserId? = null,
        hostUnlimited: Boolean = false,
    ): UseCaseResult<Lobby> {
        // Per-user "1 active game" quota; safe against concurrent double-create only under the route's withUserLock(ownerUserId) (ADR-0083, ADR-0098 §1).
        if (!hostUnlimited && ownerUserId != null) {
            repo.findActiveByOwnerUser(ownerUserId)?.let { existing ->
                return UseCaseResult(existing, emptyList())
            }
        }
        val now = clock.now()
        val owner = Player(ownerSessionId, ownerPseudonym, now, userId = ownerUserId)
        val code = mintUniqueCode(repo)
        val lobby =
            Lobby(
                id = LobbyId.generate(),
                ownerSessionId = ownerSessionId,
                players = mapOf(owner.playerId to owner),
                state = LobbyLifecycleState.WAITING,
                gridConfig = defaultGridConfig,
                game = null,
                lastActivityAt = now,
                code = code,
                ownerUserId = ownerUserId,
            )
        val saved = repo.save(lobby)
        analyticsEventSink.record(AnalyticsEvent.LobbyCreated(saved.gridConfig.toLabel()), ownerSessionId)
        return UseCaseResult(saved, listOf(LobbyEvent.PlayerJoined(owner)))
    }
}

/**
 * Owner-only: re-mint the lobby's [LobbyCode] in place (ADR-0029).
 * Membership and game state are unchanged; reconnects key on
 * `sessionId` so already-joined players keep their seats. Owner check
 * is re-verified inside the mutator (canonical TOCTOU posture) — a
 * concurrent ownership transfer is absorbed by leaving the lobby
 * unchanged.
 */
class RotateLobbyCodeUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        val newCode = mintUniqueCode(repo)
        var rotated = false
        val updated =
            repo.mutate(lobbyId) { lobby ->
                if (!lobby.isCurrentOwner(sessionId, userId)) return@mutate lobby
                rotated = true
                lobby.copy(code = newCode, lastActivityAt = clock.now())
            } ?: return failure(UseCaseError.LobbyNotFound)
        if (!rotated) return failure(UseCaseError.NotOwner)
        analyticsEventSink.record(AnalyticsEvent.LobbyCodeRotated, sessionId)
        return success(updated, listOf(LobbyEvent.CodeRotated(newCode)))
    }
}

/** Idempotent join — reconnects, owner/member rejoins (ADR-0066 (b)), and owner re-entries bypass the code check; outsiders need a valid code. */
class JoinLobbyUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        pseudonym: Pseudonym,
        code: String?,
        userId: UserId? = null,
        verifiedPseudonym: Pseudonym? = null,
        // Whether this connection has proved who it is; only a race needs it (ADR-0133 §7).
        proved: Boolean = false,
    ): UseCaseOutcome<Lobby> {
        val emitted = mutableListOf<LobbyEvent>()
        var refusal: UseCaseError? = null
        // Account-scoped seat key (ADR-0066 (e)): authed -> userId, anon -> sessionId. A second device of one account maps to the same key.
        val pid = PlayerId.of(userId, sessionId)

        // Idempotent upsert keyed on [pid]: a second device of the same account is a no-op, so no seat-move and no missing PlayerLeft. May rebind ownership to the caller.
        fun seat(
            lobby: Lobby,
            rebindOwner: Boolean,
        ): Lobby? {
            val existing = lobby.players[pid]
            // Capacity is gated only on a genuinely new seat; re-seating your own account is a net-zero no-op.
            if (existing == null && lobby.players.size >= Lobby.MAX_PLAYERS) return null
            val now = clock.now()
            val seated =
                if (existing != null) {
                    // Second device of the same account: no new row, but point the seat's transport session at the joining device so it (not only the first device) can rename/leave (ADR-0066 (e)).
                    lobby.heldFrom(sessionId, pid)
                } else {
                    // An authed socket seats under its server-verified account name, never the client frame (ADR-0066 (b) 2026-07-14 amendment); anon joins keep the client pseudonym.
                    val player = Player(sessionId, verifiedPseudonym ?: pseudonym, now, userId = userId, seat = lobby.firstFreeSeat())
                    emitted += LobbyEvent.PlayerJoined(player)
                    lobby.copy(players = lobby.players + (pid to player))
                }
            return seated.copy(
                ownerSessionId = if (rebindOwner) sessionId else lobby.ownerSessionId,
                lastActivityAt = now,
            )
        }

        val updated =
            try {
                repo.mutate(lobbyId) { stored ->
                    val lobby = stored.heldOnlyBy(pid, sessionId)
                    when {
                        lobby.mode == LobbyMode.RACE && !proved -> {
                            refusal = UseCaseError.SessionSecretMismatch
                            stored
                        }
                        // Authed owner (re)join, possibly from a new device: rebind ownerSessionId even when the seat exists (ADR-0066 (b)); seat is idempotent by pid.
                        userId != null && userId == lobby.ownerUserId -> seat(lobby, rebindOwner = true) ?: stored
                        // Reconnect / same-account second device: seat already present under pid; re-point its transport session at the joining device so this device can rename/leave (ADR-0066 (e)). Code is intentionally NOT checked here (ADR-0027).
                        lobby.hasJoined(pid) -> lobby.heldFrom(sessionId, pid).touched(clock.now())
                        // Owner re-entry without a code (ADR-0039), only for a lobby no account owns: an account owner re-enters through the arm above.
                        lobby.isOwnerless() && lobby.isOwner(sessionId) -> seat(lobby, rebindOwner = false) ?: stored
                        code != lobby.code.value -> {
                            refusal = UseCaseError.WrongCode
                            stored
                        }
                        // The seat carries the server-verified userId, so findByUserId surfaces the game cross-device and after relinquish (ADR-0066 (c)); anon joins pass null.
                        else -> seat(lobby, rebindOwner = false) ?: stored
                    }.also { if (it !== stored && lobby !== stored) emitted += LobbyEvent.SeatSetAside }
                }
            } catch (_: AccountDeletedException) {
                // As for somebody who has neither a seat here nor the code.
                return failure(UseCaseError.WrongCode)
            } ?: return failure(UseCaseError.LobbyNotFound)
        refusal?.let { return failure(it) }
        if (updated.isFull() && !updated.hasJoined(pid)) return failure(UseCaseError.LobbyFull)
        if (emitted.any { it is LobbyEvent.PlayerJoined }) {
            analyticsEventSink.record(AnalyticsEvent.LobbyJoined(updated.players.size), sessionId)
        }
        return success(updated, emitted)
    }
}

/** Updates the caller's pseudonym; player must already be in the lobby. */
class RenameSelfUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        newPseudonym: Pseudonym,
    ): UseCaseOutcome<Lobby> {
        val before = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!before.hasJoined(playerId)) return failure(UseCaseError.PlayerNotInLobby)
        var renamed = false
        val updated =
            repo.mutate(lobbyId) { lobby ->
                // Resolve by playerId, not seatBySession(sessionId): the seat's sessionId field tracks only the most-recently-joined device (ADR-0066 (e)).
                val existing = lobby.players[playerId] ?: return@mutate lobby
                renamed = true
                lobby.copy(
                    players = lobby.players + (playerId to existing.copy(pseudonym = newPseudonym)),
                    lastActivityAt = clock.now(),
                )
            } ?: return failure(UseCaseError.LobbyNotFound)
        // Player left between findById and mutate; mutator no-oped silently.
        if (!renamed) return failure(UseCaseError.PlayerNotInLobby)
        analyticsEventSink.record(AnalyticsEvent.PlayerRenamed, sessionId)
        return success(updated, listOf(LobbyEvent.PlayerRenamed(sessionId, playerId, newPseudonym)))
    }
}

/** Owner-only, WAITING-only: change the grid dimensions before Start. */
class SetGridConfigUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        config: GridConfig,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        if (current.state != LobbyLifecycleState.WAITING) return failure(UseCaseError.InvalidState)
        var changed = false
        val updated =
            repo.mutate(lobbyId) { lobby ->
                // Re-verify inside the lock: a concurrent startGame may have transitioned the lobby.
                if (!lobby.isCurrentOwner(sessionId, userId) || lobby.state != LobbyLifecycleState.WAITING) return@mutate lobby
                changed = true
                lobby.copy(gridConfig = config, lastActivityAt = clock.now())
            } ?: return failure(UseCaseError.LobbyNotFound)
        if (!changed) {
            return if (!updated.isCurrentOwner(sessionId, userId)) failure(UseCaseError.NotOwner) else failure(UseCaseError.InvalidState)
        }
        return success(updated, listOf(LobbyEvent.GridConfigChanged(config)))
    }
}

/** Owner-only: fetch a puzzle for the current grid size and transition to IN_PROGRESS. */
class StartGameUseCase(
    private val repo: LobbyRepository,
    private val puzzleProvider: PuzzleProvider,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        if (current.mode == LobbyMode.RACE || current.state != LobbyLifecycleState.WAITING) return failure(UseCaseError.InvalidState)
        // Fetch outside the lock — IO must not stall other lobbies' mutators.
        val puzzle = puzzleProvider.fetch(current.gridConfig.width, current.gridConfig.height, sessionId)
        // Session is created inside the mutator so startedAt is stamped under the lock and a
        // concurrent double-tap cannot overwrite a live session with a second one.
        var session: GameSession? = null
        val updated =
            repo.mutate(lobbyId) { lobby ->
                if (!lobby.isCurrentOwner(sessionId, userId)) return@mutate lobby
                if (lobby.mode == LobbyMode.RACE || lobby.state != LobbyLifecycleState.WAITING) return@mutate lobby
                val now = clock.now()
                val s = GameSession(puzzle, emptyMap(), now, null)
                session = s
                lobby.copy(state = LobbyLifecycleState.IN_PROGRESS, game = s, lastActivityAt = now)
            } ?: return failure(UseCaseError.LobbyNotFound)
        val started = session ?: return failure(UseCaseError.InvalidState)
        analyticsEventSink.record(
            AnalyticsEvent.GameStarted(updated.gridConfig.toLabel(), updated.players.size),
            sessionId,
        )
        return success(updated, listOf(LobbyEvent.GameStarted(started)))
    }
}

/** Owner-only: from COMPLETED, start a fresh game reusing the lobby's gridConfig (ADR-0113). */
class RematchUseCase(
    private val repo: LobbyRepository,
    private val puzzleProvider: PuzzleProvider,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        expectedCompletedAt: Instant? = null,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        if (current.mode == LobbyMode.RACE || current.state != LobbyLifecycleState.COMPLETED) return failure(UseCaseError.InvalidState)
        // Fetch outside the lock — IO must not stall other lobbies' mutators.
        val puzzle = puzzleProvider.fetch(current.gridConfig.width, current.gridConfig.height, sessionId)
        var session: GameSession? = null
        val updated =
            repo.mutate(lobbyId) { lobby ->
                if (!lobby.isCurrentOwner(sessionId, userId) || lobby.state != LobbyLifecycleState.COMPLETED) return@mutate lobby
                // Staleness guard (ADR-0113): a timer from a prior game must not restart a newer one.
                if (expectedCompletedAt != null && lobby.game?.completedAt != expectedCompletedAt) return@mutate lobby
                val now = clock.now()
                val s = GameSession(puzzle, emptyMap(), now, null)
                session = s
                lobby.copy(state = LobbyLifecycleState.IN_PROGRESS, game = s, lastActivityAt = now)
            } ?: return failure(UseCaseError.LobbyNotFound)
        // session stays null when a guard short-circuited the mutator (not owner / not COMPLETED / stale).
        val started =
            session ?: return if (!updated.isCurrentOwner(sessionId, userId)) {
                failure(UseCaseError.NotOwner)
            } else {
                failure(UseCaseError.InvalidState)
            }
        analyticsEventSink.record(
            AnalyticsEvent.GameStarted(updated.gridConfig.toLabel(), updated.players.size),
            sessionId,
        )
        return success(updated, listOf(LobbyEvent.GameStarted(started)))
    }
}

/** Owner-only: return a COMPLETED lobby, or a race at any time, to WAITING to pick a new grid (ADR-0113, ADR-0133). */
class ReturnToSalonUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId? = null,
        puzzleId: UUID? = null,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        if (!current.mayReturn(puzzleId)) return failure(UseCaseError.InvalidState)
        var returned = false
        val updated =
            repo.mutate(lobbyId) { lobby ->
                if (!lobby.isCurrentOwner(sessionId, userId) || !lobby.mayReturn(puzzleId)) return@mutate lobby
                returned = true
                lobby.copy(state = LobbyLifecycleState.WAITING, game = null, lastActivityAt = clock.now())
            } ?: return failure(UseCaseError.LobbyNotFound)
        if (!returned) {
            return if (!updated.isCurrentOwner(sessionId, userId)) failure(UseCaseError.NotOwner) else failure(UseCaseError.InvalidState)
        }
        return success(updated, listOf(LobbyEvent.ReturnedToSalon))
    }

    /** A race may end at any time (ADR-0133), a shared game once it is solved. */
    private fun Lobby.mayReturn(puzzleId: UUID?): Boolean =
        if (mode == LobbyMode.RACE) game != null && canEndRace(puzzleId) else state == LobbyLifecycleState.COMPLETED
}

/**
 * Removes a player from a lobby. Does NOT transfer ownership when the
 * owner leaves — the owner is expected to return via My-games
 * (ADR-0039). An owned lobby persists when emptied, cleaned up by
 * [LobbyGarbageCollector]'s state-specific TTL; an already-ownerless
 * lobby emptied by the last player leaving is destroyed immediately
 * instead (ADR-0055/0098).
 *
 * Manual ownership transfer is intentionally out of scope. The only
 * code path that transfers ownership is RGPD erasure (see ADR-0039 §f
 * and EraseSessionUseCase), where the user is gone permanently and
 * leaving a "dead owner" would lock the rest out of owner-gated
 * actions.
 *
 * If an owner clears localStorage without erasing, owner-only actions
 * (start, kick) become unavailable until they rejoin; non-owner play
 * continues. Acceptable until OAuth.
 *
 * `onlyWhileWaiting` is for a leave nobody asked for (lost connection): a
 * started game keeps its seats (ADR-0055 amendment 2026-12-28).
 */
class LeaveLobbyUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        onlyWhileWaiting: Boolean = false,
    ): UseCaseOutcome<Lobby?> {
        val events = mutableListOf<LobbyEvent>(LobbyEvent.PlayerLeft(sessionId, playerId))
        var playerWasPresent = false
        var seatKept = false
        var destroyed = false
        val updated =
            repo.mutate(lobbyId) { lobby ->
                // Resolve by playerId, not seatBySession(sessionId): the seat's sessionId field tracks only the most-recently-joined device (ADR-0066 (e)).
                if (!lobby.hasJoined(playerId)) return@mutate lobby
                playerWasPresent = true
                if (onlyWhileWaiting && lobby.state != LobbyLifecycleState.WAITING) {
                    seatKept = true
                    return@mutate lobby
                }
                // Keep ownerSessionId unchanged; an owned lobby persists when emptied (owner returns via My-games).
                val next = lobby.copy(players = lobby.players - playerId, lastActivityAt = clock.now())
                // ADR-0055/0098: the last player leaving an ownerless lobby leaves a ghost -- delete it now.
                if (next.isDefunct()) {
                    destroyed = true
                    null
                } else {
                    next
                }
            }
        // destroyed => Success(null); else updated == null unambiguously means "lobby does not exist".
        if (destroyed) {
            analyticsEventSink.record(AnalyticsEvent.LobbyLeft, sessionId)
            return success(null, events)
        }
        if (updated == null) return failure(UseCaseError.LobbyNotFound)
        if (!playerWasPresent) return failure(UseCaseError.PlayerNotInLobby)
        if (seatKept) return failure(UseCaseError.InvalidState)
        analyticsEventSink.record(AnalyticsEvent.LobbyLeft, sessionId)
        return success(updated, events)
    }
}

/**
 * Explicit relinquish (ADR-0098 §2): the current owner gives up the game, which becomes ownerless,
 * and their own seat is dropped. Only the owner may relinquish — the disconnect grace path (a plain
 * [LeaveLobbyUseCase]) never touches ownership. Owner check is re-verified inside
 * [LobbyRepository.relinquishOwnership]'s lock, not here.
 */
class RelinquishOwnershipUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby?> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.isCurrentOwner(sessionId, userId)) return failure(UseCaseError.NotOwner)
        return when (val outcome = repo.relinquishOwnership(lobbyId, sessionId, userId, clock.now())) {
            is RelinquishOutcome.Relinquished ->
                success(outcome.lobby, listOf(LobbyEvent.PlayerLeft(sessionId, PlayerId.of(current.ownerUserId, sessionId))))
            RelinquishOutcome.NotOwner -> failure(UseCaseError.NotOwner)
            RelinquishOutcome.LobbyNotFound -> failure(UseCaseError.LobbyNotFound)
        }
    }
}

/**
 * Relinquish by owner userId (ADR-0098 §2, 2026-07-08 amendment): the REST `DELETE .../ownership`
 * path. The home-screen caller does not hold the live owner seat, so authorization is on
 * [Lobby.ownerUserId] (the sticky owner), not on `ownerSessionId`. An already-ownerless lobby has a
 * null ownerUserId and so fails the owner check -> NotOwner, making relinquish idempotently
 * rejected. Owner check is re-verified inside [LobbyRepository.relinquishOwnershipByUser]'s lock.
 */
class RelinquishOwnershipByUserUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        userId: UserId,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (current.ownerUserId != userId) return failure(UseCaseError.NotOwner)
        return when (val outcome = repo.relinquishOwnershipByUser(lobbyId, userId, clock.now())) {
            is RelinquishOutcome.Relinquished ->
                success(outcome.lobby, listOf(LobbyEvent.PlayerLeft(current.ownerSessionId, PlayerId.of(userId, current.ownerSessionId))))
            RelinquishOutcome.NotOwner -> failure(UseCaseError.NotOwner)
            RelinquishOutcome.LobbyNotFound -> failure(UseCaseError.LobbyNotFound)
        }
    }
}

/**
 * REST leave/delete-a-game-from-a-list (ADR-0098 amendment 2026-07-08): the caller drops their seat,
 * and if they are the current owner ownership is relinquished too. Composed from the shipped
 * [RelinquishOwnershipByUserUseCase] (owner path) and [LeaveLobbyUseCase] (non-owner path); with the
 * ADR-0055 destroy-ownerless-and-empty rule this yields delete-if-alone / leave-if-others for owner
 * and non-owner callers alike. Ownership is checked first: an owner may relinquish/delete their game
 * whether or not they still hold a seat (ownership is sticky across disconnect, ADR-0066, so a hosted
 * game shows in "Mes parties" after the owner's seat is dropped). A non-owner is resolved by verified
 * userId and gets [UseCaseError.NotPresentInLobby] when unseated (guests are 401'd at the route per
 * ADR-0060's 2026-06-29 amendment).
 */
class LeaveMembershipUseCase(
    private val repo: LobbyRepository,
    private val leaveLobby: LeaveLobbyUseCase,
    private val relinquishByUser: RelinquishOwnershipByUserUseCase,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        userId: UserId,
    ): UseCaseOutcome<MembershipLeaveResult> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        return if (current.ownerUserId == userId) {
            when (val outcome = relinquishByUser(lobbyId, userId)) {
                is UseCaseOutcome.Success ->
                    success(MembershipLeaveResult(outcome.result.value, relinquishedOwnership = true), outcome.result.events)
                is UseCaseOutcome.Failure -> outcome
            }
        } else {
            val seat =
                current.players.values.firstOrNull { it.userId == userId }
                    ?: return failure(UseCaseError.NotPresentInLobby)
            when (val outcome = leaveLobby(lobbyId, seat.sessionId, seat.playerId)) {
                is UseCaseOutcome.Success ->
                    success(MembershipLeaveResult(outcome.result.value, relinquishedOwnership = false), outcome.result.events)
                is UseCaseOutcome.Failure -> outcome
            }
        }
    }
}

/** Surviving lobby (null if destroyed) plus whether the caller's departure relinquished ownership -- drives the peer ownershipChanged broadcast. */
data class MembershipLeaveResult(
    val lobby: Lobby?,
    val relinquishedOwnership: Boolean,
)

/**
 * Claim an ownerless game (ADR-0098 §2): a player present in a non-terminal, ownerless lobby takes
 * ownership, quota-gated (ADR-0098 §1/§5) unless [hostUnlimited]. Presence and ownerless-ness are
 * re-verified inside [LobbyRepository.claimOwnership]'s lock; the quota re-check runs under the api
 * edge's `withUserLock(userId)` (it cannot enter the non-suspend mutator) so two claimers cannot both
 * win.
 */
class ClaimLobbyOwnershipUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId,
        hostUnlimited: Boolean = false,
    ): UseCaseOutcome<Lobby> {
        val current = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (!current.hasJoined(PlayerId.of(userId, sessionId))) return failure(UseCaseError.NotPresentInLobby)
        if (!current.isOwnerless()) return failure(UseCaseError.AlreadyOwned)
        if (!hostUnlimited && repo.findActiveByOwnerUser(userId) != null) return failure(UseCaseError.QuotaExceeded)
        return when (val outcome = repo.claimOwnership(lobbyId, sessionId, userId, clock.now())) {
            is ClaimOutcome.Claimed -> success(outcome.lobby, emptyList())
            ClaimOutcome.NotPresentInLobby -> failure(UseCaseError.NotPresentInLobby)
            ClaimOutcome.AlreadyOwned -> failure(UseCaseError.AlreadyOwned)
            ClaimOutcome.LobbyNotFound -> failure(UseCaseError.LobbyNotFound)
        }
    }
}

/**
 * Records a single cell write under last-write-wins (ADR-0018 §"Conflict policy"). When the new
 * write transitions the puzzle to fully solved, the lobby moves to COMPLETED and a [LobbyEvent.GameSolved]
 * event is appended. Lobby must be IN_PROGRESS and the player must be a member.
 *
 * Word lock detection: per the v1 wire (grid/api/openapi.yaml `LetterCell`),
 * the canonical letter is stripped from `GET /v1/puzzles/{id}` so the
 * client (and game-api) never see the solution. To know whether a fill
 * just completed a correct word, this use case delegates to
 * [WordValidator] (HTTP adapter calls grid's per-word
 * `POST /validate-word`, ADR-0084). The validator is queried OUTSIDE the
 * per-lobby mutator so the lock is not held across an HTTP call.
 */
class UpdateCellUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
    wordValidator: WordValidator,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
    log: Logger = LoggerFactory.getLogger(UpdateCellUseCase::class.java),
) {
    private val words = WordChecker(wordValidator, log)

    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        position: Position,
        letter: Letter?,
        puzzleId: UUID? = null,
        turn: LobbyTurn = LobbyTurn.Immediate,
    ): UseCaseOutcome<Lobby> {
        val written = turn.run { write(lobbyId, sessionId, playerId, position, letter, puzzleId) }
        if (written !is UseCaseOutcome.Success) return written
        val updated = written.result.value
        val events = written.result.events
        val stamp = events.filterIsInstance<LobbyEvent.CellUpdated>().firstOrNull()?.writtenAt ?: return written

        // Step 2: ask grid about the words this letter completes, outside the lock and the turn.
        val session = updated.game
        if (session == null || letter == null) return written
        val letters = session.entries.mapValues { it.value.letter }
        val verdict = words.check(lobbyId, session.puzzle, position, letters, session.lockedPositions.keys)
        // ADR-0085: broadcast wrong-completion cells so clients shake synchronously, mirror of WordLocked.
        val rejected = verdict.rejected.takeIf { it.isNotEmpty() }?.let { LobbyEvent.WordRejected(it, stamp) }
        val unchecked = LobbyEvent.WordsUnchecked.takeIf { verdict.unanswered }
        val finder = Finder(playerId, updated.players[playerId]?.sessionId ?: sessionId)
        val judged =
            turn.run {
                lock(updated, verdict.correct, verdict.correct.mapValues { finder }, sessionId, stamp, listOfNotNull(rejected, unchecked))
            }
        return if (judged is UseCaseOutcome.Success) success(judged.result.value, events + judged.result.events) else judged
    }

    // Step 1: write the cell entry; locked cells short-circuit. Completion is decided in step 3 once the winning word locks.
    private suspend fun write(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        position: Position,
        letter: Letter?,
        puzzleId: UUID?,
    ): UseCaseOutcome<Lobby> {
        var writtenAt: Instant? = null
        val updated =
            repo.mutate(lobbyId) { lobby ->
                // A race keeps its letters in its private grids: see WriteRaceLetterUseCase.
                if (lobby.mode == LobbyMode.RACE || lobby.state != LobbyLifecycleState.IN_PROGRESS) return@mutate lobby
                val seat = lobby.players[playerId] ?: return@mutate lobby
                val session = lobby.game ?: return@mutate lobby
                if (puzzleId != null && puzzleId != session.puzzle.id) return@mutate lobby
                // Locked cells silently ignore writes — no event, no broadcast, no lastActivityAt
                // bump (so peers' idle timers do not reset on attempts to overwrite a sage cell).
                if (position in session.lockedPositions) return@mutate lobby
                val now = clock.now().also { writtenAt = it }
                val entries =
                    if (letter == null) {
                        session.entries - position
                    } else {
                        session.entries + (position to CellEntry(seat.sessionId, letter, now))
                    }
                lobby.copy(game = session.copy(entries = entries), lastActivityAt = now)
            } ?: return failure(UseCaseError.LobbyNotFound)
        // writtenAt is null when the mutator short-circuited (player not in lobby, not IN_PROGRESS,
        // or position already locked). The locked-no-op case must surface as success-with-no-events.
        val stamp = writtenAt ?: return passthroughOrFailure(updated, playerId)
        return success(updated, listOf(LobbyEvent.CellUpdated(sessionId, position, letter, stamp)))
    }

    /** Asks again about every full word not found yet: the letters already there ask nothing by themselves. */
    suspend fun recheck(
        lobbyId: LobbyId,
        turn: LobbyTurn = LobbyTurn.Immediate,
    ): UseCaseOutcome<Lobby> {
        val lobby = repo.findById(lobbyId) ?: return failure(UseCaseError.LobbyNotFound)
        if (lobby.mode != LobbyMode.RACE &&
            lobby.state == LobbyLifecycleState.COMPLETED
        ) {
            return success(lobby, listOf(LobbyEvent.AlreadySettled))
        }
        val session = lobby.game?.takeIf { lobby.mode != LobbyMode.RACE && lobby.state == LobbyLifecycleState.IN_PROGRESS }
        val last = session?.entries?.values?.maxByOrNull { it.writtenAt } ?: return success(lobby, emptyList())
        val letters = session.entries.mapValues { it.value.letter }
        val verdict = words.check(lobbyId, session.puzzle, written = null, letters, session.lockedPositions.keys)
        val events = if (verdict.unanswered) listOf(LobbyEvent.WordsUnchecked) else emptyList()
        return turn.run { lock(lobby, verdict.correct, lobby.findersOf(verdict.correct.keys), last.sessionId, last.writtenAt, events) }
    }

    /** Each word belongs to whoever wrote its last letter, and a cell shared by two of them to the first (ADR-0086). */
    private fun Lobby.findersOf(correct: Set<Position>): Map<Position, Finder> {
        val session = game ?: return emptyMap()
        val found = correct + session.lockedPositions.keys
        val finders = mutableMapOf<Position, Finder>()
        session.puzzle.clues
            .map(::wordPositions)
            .filter { word -> found.containsAll(word) && word.any { it in correct } }
            .map { word -> word to word.mapNotNull(session.entries::get).maxBy { it.writtenAt } }
            .sortedBy { (_, last) -> last.writtenAt }
            .forEach { (word, last) ->
                val finder = seatBySession(last.sessionId)?.playerId ?: PlayerId(last.sessionId.value)
                word.filter { it in correct }.forEach { finders.putIfAbsent(it, Finder(finder, last.sessionId)) }
            }
        return finders
    }

    /** Who found a word, as known when grid was asked. */
    private data class Finder(
        val playerId: PlayerId,
        val sessionId: SessionId,
    )

    /** The player [finder] is now; nobody once erased (ADR-0055), while one who has left still signs their letters. */
    private fun Lobby.creditedNow(finder: Finder): PlayerId =
        when {
            hasJoined(finder.playerId) -> finder.playerId
            game
                ?.entries
                .orEmpty()
                .values
                .none { it.sessionId == finder.sessionId } -> PlayerId.ANON
            else -> seatBySession(finder.sessionId)?.playerId ?: finder.playerId
        }

    // Step 3: re-enter the mutator to commit the locks. Filter to positions
    // whose live letter still matches what was validated — a concurrent
    // write may have put a different letter between step 1 and here. That write
    // was already broadcast via cellUpdated, so locking a position with a stale
    // letter would show peers a sage cell with the wrong letter. Leaving it
    // unlocked lets the correct-letter player retype to retrigger the lock.
    private suspend fun lock(
        checked: Lobby,
        correct: Map<Position, Letter>,
        finders: Map<Position, Finder>,
        sessionId: SessionId,
        stamp: Instant,
        events: List<LobbyEvent>,
    ): UseCaseOutcome<Lobby> {
        if (correct.isEmpty()) return success(checked, events)
        var actualLocks = emptyMap<Position, PlayerId>()
        var settled = false
        var solved: LobbyEvent.GameSolved? = null
        repo.mutate(checked.id) { lobby ->
            val s = lobby.game?.takeIf { it.puzzle.id == checked.game?.puzzle?.id } ?: return@mutate lobby
            // First-writer-wins (ADR-0086): re-filter against the live lock map so a
            // position a crossing word locked between step 1 and here keeps its owner.
            actualLocks =
                finders
                    .filterKeys { it !in s.lockedPositions && s.entries[it]?.letter == correct[it] }
                    .mapValues { (_, finder) -> lobby.creditedNow(finder) }
            settled = s.lockedPositions.keys.containsAll(correct.keys)
            if (actualLocks.isEmpty()) return@mutate lobby
            val locked = s.copy(lockedPositions = s.lockedPositions + actualLocks)
            val activeAt = maxOf(lobby.lastActivityAt, stamp)
            // Completion (ADR-0084): checked on locks, not the raw cell write — the winning lock tips the grid to solved.
            if (locked.isSolved() && s.completedAt == null) {
                solved = LobbyEvent.GameSolved(Duration.between(s.startedAt, stamp).toMillis(), s.entries)
                lobby.copy(state = LobbyLifecycleState.COMPLETED, game = locked.copy(completedAt = stamp), lastActivityAt = activeAt)
            } else {
                lobby.copy(game = locked, lastActivityAt = activeAt)
            }
        }
        if (actualLocks.isEmpty()) return success(checked, events + listOfNotNull(LobbyEvent.AlreadySettled.takeIf { settled }))
        val lockedWords =
            actualLocks.entries.groupBy({ it.value }, { it.key }).map { (finder, cells) ->
                LobbyEvent.WordLocked(cells.toSet(), finder, stamp)
            }
        val finalLobby = repo.findById(checked.id) ?: checked
        solved?.let {
            analyticsEventSink.record(
                AnalyticsEvent.GameSolved(
                    gridSize = finalLobby.gridConfig.toLabel(),
                    playerCount = finalLobby.players.size,
                    durationMs = it.durationMs,
                ),
                sessionId,
            )
        }
        return success(finalLobby, events + lockedWords + listOfNotNull(solved))
    }

    private fun passthroughOrFailure(
        lobby: Lobby,
        playerId: PlayerId,
    ): UseCaseOutcome<Lobby> =
        when {
            lobby.mode == LobbyMode.RACE || lobby.state != LobbyLifecycleState.IN_PROGRESS -> failure(UseCaseError.InvalidState)
            !lobby.hasJoined(playerId) -> failure(UseCaseError.PlayerNotInLobby)
            // Otherwise the cell is locked, or the letter was for another puzzle: success with no events.
            else -> success(lobby, emptyList())
        }
}
