package com.bliss.game.domain

import java.time.Instant
import kotlin.time.Duration
import kotlin.time.toKotlinDuration

enum class LobbyLifecycleState {
    WAITING,
    IN_PROGRESS,
    COMPLETED,
}

/** One grid for everybody, or one private grid each (ADR-0133). */
enum class LobbyMode { TOGETHER, RACE }

data class Player(
    val sessionId: SessionId,
    val pseudonym: Pseudonym,
    val joinedAt: Instant,
    val userId: UserId? = null,
    /** Place in the lobby, hence the player's colour (ADR-0129 §7); it never moves while they stay. */
    val seat: Int = 0,
) {
    // Account-scoped identity (ADR-0066 (e)): authed seats key on userId, anon on the device session; sessionId stays for transport correlation.
    val playerId: PlayerId get() = PlayerId.of(userId, sessionId)
}

/** Join order; sessionId breaks ties so every projection lists players identically. */
internal val JOIN_ORDER: Comparator<Player> = compareBy({ it.joinedAt }, { it.sessionId.value })

/**
 * A single placed letter in the canonical entries map. Conflicts are resolved
 * last-write-wins per ADR-0018 (§"Conflict policy"); only [writtenAt] decides
 * ordering, [sessionId] is for attribution / UI tinting only.
 */
data class CellEntry(
    val sessionId: SessionId,
    val letter: Letter,
    val writtenAt: Instant,
)

/**
 * Live game state embedded in a [Lobby] once the owner has clicked Start.
 * [entries] is the authoritative server-side cell map; [completedAt] is null
 * until the puzzle is solved. [lockedPositions] maps each cumulatively
 * locked cell to the [PlayerId] that first locked it (first-writer-wins on
 * crossings, ADR-0086; account-scoped per ADR-0066 (e)) — server-enforced
 * read-only and surfaced on the lobbyState snapshot for late-joiners.
 */
data class GameSession(
    val puzzle: GamePuzzle,
    val entries: Map<Position, CellEntry>,
    val startedAt: Instant,
    val completedAt: Instant?,
    val lockedPositions: Map<Position, PlayerId> = emptyMap(),
    /** Ranks a race has given (ADR-0133 §4); counted here so that a rank outlives the data of whoever held it. */
    val ranksGiven: Int = 0,
) {
    init {
        if (completedAt != null) {
            require(!completedAt.isBefore(startedAt)) {
                "GameSession completedAt ($completedAt) must not be before startedAt ($startedAt)"
            }
        }
    }

    /** Solved when every letter cell is server-locked; the answer key is stripped from the wire (ADR-0084), so completion is derived from locks, never from [LetterCell.answer] (null in prod). */
    fun isSolved(): Boolean {
        val letterPositions = letterCellPositions()
        return letterPositions.isNotEmpty() && lockedPositions.keys.containsAll(letterPositions)
    }

    internal fun letterCellPositions(): Set<Position> =
        puzzle.cells
            .asSequence()
            .filterIsInstance<LetterCell>()
            .map { it.position }
            .toSet()

    /** Wall-clock duration. Frozen at [completedAt] once solved, else live. */
    fun duration(now: Instant): Duration {
        val end = completedAt ?: now
        return java.time.Duration
            .between(startedAt, end)
            .toKotlinDuration()
    }
}

/**
 * In-memory lobby aggregate. State machine: WAITING → IN_PROGRESS → COMPLETED.
 * `game` is null while WAITING and required otherwise (validated in [init]).
 *
 * [lastActivityAt] is bumped on every state-changing use case (create, join,
 * rename, setGridConfig, startGame, updateCell, leave). It is consumed by the
 * lobby garbage collector to evict abandoned WAITING lobbies and is purely
 * server-side bookkeeping — not on the wire (see `game/api/openapi.yaml`).
 */
data class Lobby(
    val id: LobbyId,
    val ownerSessionId: SessionId,
    val players: Map<PlayerId, Player>,
    val state: LobbyLifecycleState,
    val gridConfig: GridConfig,
    val game: GameSession?,
    val lastActivityAt: Instant,
    val code: LobbyCode,
    val title: LobbyTitle? = null,
    // Set once at create; survives the leave-grace that drops the owner's seat, so findByUserId stays visible (ADR-0066 amendment 2026-07-05).
    val ownerUserId: UserId? = null,
    val mode: LobbyMode = LobbyMode.TOGETHER,
) {
    init {
        require(players.size <= MAX_PLAYERS) {
            "Lobby may hold at most $MAX_PLAYERS players, was ${players.size}"
        }
        // Per ADR-0055, the owner may be absent from `players` once they have left;
        // ownership is a logical identifier preserved across the owner's
        // disconnect so they can return via My-games. Owner-only actions are
        // gated on isOwner(sessionId), not on player membership.
        when (state) {
            LobbyLifecycleState.WAITING ->
                require(game == null) { "Lobby in WAITING must not carry a GameSession" }
            LobbyLifecycleState.IN_PROGRESS, LobbyLifecycleState.COMPLETED ->
                require(game != null) { "Lobby in $state must carry a GameSession" }
        }
        if (state == LobbyLifecycleState.COMPLETED) {
            require(game!!.completedAt != null) {
                "Lobby in COMPLETED must have a completedAt timestamp on its GameSession"
            }
        }
    }

    fun isOwner(sessionId: SessionId): Boolean = !sessionId.isReserved() && ownerSessionId == sessionId

    // Ownership is a claimable lease (ADR-0098 §2): a null ownerUserId means relinquished/vacated.
    fun isOwnerless(): Boolean = ownerUserId == null

    /** Somebody may start the next game: an account, even absent, or a guest who still holds their seat. */
    fun hasHost(): Boolean = !isOwnerless() || hasJoined(PlayerId.of(null, ownerSessionId))

    // ADR-0055/0098: an ownerless AND empty lobby is a ghost nobody owns or plays -- destroy it now, not at the 7-day ownerless GC.
    fun isDefunct(): Boolean = isOwnerless() && players.isEmpty()

    /** The account decides for an account-owned lobby; the session only counts for a seated owner without an account (ADR-0098 §2). */
    fun isCurrentOwner(
        sessionId: SessionId,
        userId: UserId?,
    ): Boolean =
        if (ownerUserId != null) {
            ownerUserId == userId
        } else {
            isOwner(sessionId) && hasJoined(PlayerId.of(null, sessionId))
        }

    /** Explicit relinquish (ADR-0098 §2): drop ownership to ownerless, leaving seat/state/game intact. */
    fun relinquishOwner(now: Instant): Lobby = copy(ownerUserId = null, lastActivityAt = now)

    /** Claim an ownerless lease (ADR-0098 §2): rebind ownership to the claiming session/user. */
    fun claimOwner(
        sessionId: SessionId,
        userId: UserId,
        now: Instant,
    ): Lobby = copy(ownerUserId = userId, ownerSessionId = sessionId, lastActivityAt = now)

    fun isFull(): Boolean = players.size >= MAX_PLAYERS

    /** The seat the next player to join takes. */
    fun firstFreeSeat(): Int = firstFreeSeat(players.values.map { it.seat })

    fun hasJoined(playerId: PlayerId): Boolean = players.containsKey(playerId)

    /** Resolve a seat from a device [SessionId] (the transport key). Anon and single-device authed callers only carry their session. */
    fun seatBySession(sessionId: SessionId): Player? = players.values.firstOrNull { it.sessionId == sessionId }

    /** Whether whoever plays as [playerId] from [sessionId] holds a seat; signing in or out elsewhere changes the first and keeps the second. */
    fun isSeated(
        playerId: PlayerId,
        sessionId: SessionId,
    ): Boolean = hasJoined(playerId) || (!sessionId.isReserved() && seatBySession(sessionId) != null)

    /** The session's seat, when [userId] may act on it: a seat held by an account answers to that account only. */
    fun seatHeldBy(
        sessionId: SessionId,
        userId: UserId?,
    ): Player? = seatBySession(sessionId)?.takeIf { it.userId == null || it.userId == userId }

    /** Whether the session alone, without any account, gives access to this lobby. */
    fun isReachedBySession(sessionId: SessionId): Boolean =
        !sessionId.isReserved() && ((isOwnerless() && isOwner(sessionId)) || seatHeldBy(sessionId, userId = null) != null)

    /** Whether [sessionId] has no seat here any more but is still named, by its letters or as the last host. */
    fun isLeftBehindBy(sessionId: SessionId): Boolean =
        seatBySession(sessionId) == null &&
            (
                (isOwnerless() && isOwner(sessionId)) ||
                    game
                        ?.entries
                        .orEmpty()
                        .values
                        .any { it.sessionId == sessionId }
            )

    /** The host frees the seat of [playerId], and [newCode] replaces the one they may know. */
    fun removing(
        playerId: PlayerId,
        newCode: LobbyCode,
        now: Instant,
    ): Lobby = copy(players = players - playerId, code = newCode, lastActivityAt = now)

    fun playersInJoinOrder(): List<Player> = players.values.sortedWith(JOIN_ORDER)

    /** Returns a copy with [lastActivityAt] advanced to [now]. */
    fun touched(now: Instant): Lobby = copy(lastActivityAt = now)

    companion object {
        const val MAX_PLAYERS = 8

        fun firstFreeSeat(taken: Collection<Int>): Int = (0 until MAX_PLAYERS).first { it !in taken }
    }
}
