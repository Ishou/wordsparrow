package com.bliss.game.application.usecases

import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.LobbyTitle
import com.bliss.game.domain.Player
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.RaceGrid
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import java.time.Instant

/**
 * Light-weight projection of [Lobby] for the "My games" surface (ADR-0039).
 * Carries only the fields a session list card needs — full [Lobby] state
 * (player ids, game grid, locks) stays server-side until the user opens a
 * lobby.
 *
 * Kept in the same file as [ListLobbiesForSession] because the use case is
 * the sole producer and the DTO is part of its public contract.
 */
data class LobbySummary(
    val id: LobbyId,
    val code: LobbyCode,
    val state: LobbyLifecycleState,
    val gridConfig: GridConfig,
    val playerCount: Int,
    val lastActivityAt: Instant,
    val progress: LobbyProgress,
    // ADR-0098 §2: null owner_user_id -> claimable ownerless game.
    val ownerless: Boolean,
    val title: LobbyTitle?,
    val players: List<LobbySummaryPlayer>,
    val owned: Boolean,
    /** Whether the reader still has a grid to finish in the current race, won or not (ADR-0133 §6); null outside a race. */
    val stillToFinish: Boolean? = null,
)

/** Names a seat without its session or user id: a list row never needs either. */
data class LobbySummaryPlayer(
    val pseudonym: Pseudonym,
    val self: Boolean,
    val seat: Int = 0,
)

data class LobbyProgress(
    val solvedCells: Int,
    val totalCells: Int,
) {
    init {
        require(solvedCells >= 0) { "solvedCells must be non-negative, was $solvedCells" }
        require(totalCells >= 0) { "totalCells must be non-negative, was $totalCells" }
        require(solvedCells <= totalCells) {
            "solvedCells ($solvedCells) must not exceed totalCells ($totalCells)"
        }
    }
}

/**
 * Returns a session's lobbies as light-weight summaries, ordered by
 * lastActivityAt descending. Only IN_PROGRESS and COMPLETED lobbies are
 * returned — WAITING (un-started) lobbies are excluded because they are
 * "salons d'attente", not "parties". Surfacing them produced confusing
 * 404 toasts when the WAITING TTL evicted them between the list fetch
 * and a rejoin click (ADR-0039 amendment 2026-05-12). WAITING lobbies
 * remain reachable via direct URL / invite code.
 *
 * Filtering lives in the repository so the listing is consistent across
 * adapters and avoids leaking WAITING lobby ids to the client.
 *
 * Pure transform: no events emitted, no clock injection — we deliberately
 * do not bump [Lobby.lastActivityAt] on a read.
 */
class ListLobbiesForSession(
    private val repo: LobbyRepository,
    private val races: RaceRepository,
) {
    suspend operator fun invoke(sessionId: SessionId): List<LobbySummary> =
        repo.findBySessionId(sessionId).mapNotNull { lobby ->
            lobby.toSummary(races, owned = lobby.isCurrentOwner(sessionId, userId = null)) { it.sessionId == sessionId }
        }
}

/** Cross-device variant (ADR-0066): same summary shape, keyed by the cookie-resolved userId. */
class ListLobbiesForUser(
    private val repo: LobbyRepository,
    private val races: RaceRepository,
) {
    suspend operator fun invoke(userId: UserId): List<LobbySummary> =
        repo.findByUserId(userId).mapNotNull { lobby ->
            lobby.toSummary(races, owned = lobby.ownerUserId == userId) { it.userId == userId }
        }
}

/** Null when a race went back to the waiting room, or disappeared, while the list was being read. */
private suspend fun Lobby.toSummary(
    races: RaceRepository,
    owned: Boolean,
    isSelf: (Player) -> Boolean,
): LobbySummary? {
    if (mode != LobbyMode.RACE) return summaryOf(game!!.lockedPositions.size, owned, isSelf)
    val race = races.findRace(id)?.takeIf { it.lobby.game != null } ?: return null
    // A finished grid outlives the seat of its player, so the grid is looked for by its own player.
    val own: RaceGrid? = race.grids.values.firstOrNull { isSelf(it.player) }
    return race.lobby
        .summaryOf(own?.locked?.size ?: 0, owned, isSelf)
        .copy(stillToFinish = own != null && own.finish == null && !own.gaveUp)
}

// Counts locked cells: grid strips LetterCell.answer from the wire, so answer-based counting always returns 0.
private fun Lobby.summaryOf(
    solvedCells: Int,
    owned: Boolean,
    isSelf: (Player) -> Boolean,
): LobbySummary =
    LobbySummary(
        id = id,
        code = code,
        state = state,
        gridConfig = gridConfig,
        playerCount = players.size,
        lastActivityAt = lastActivityAt,
        // WAITING is excluded above; IN_PROGRESS/COMPLETED always carry a GameSession.
        progress = LobbyProgress(solvedCells, totalCells = game!!.puzzle.cells.count { it is LetterCell }),
        ownerless = isOwnerless(),
        title = title,
        players = playersInJoinOrder().map { LobbySummaryPlayer(it.pseudonym, isSelf(it), it.seat) },
        owned = owned,
    )
