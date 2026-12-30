package com.bliss.game.application.usecases

import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.analytics.AnalyticsEvent
import org.slf4j.Logger
import org.slf4j.LoggerFactory
import java.time.Duration
import java.util.UUID

/**
 * Writes one letter in the caller's own grid of a race (ADR-0133 §2, §4). Every event is for the
 * connections of that player alone; the others learn where they are from the standings.
 */
class WriteRaceLetterUseCase(
    private val races: RaceRepository,
    private val clock: Clock,
    wordValidator: WordValidator,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
    log: Logger = LoggerFactory.getLogger(WriteRaceLetterUseCase::class.java),
) {
    private val words = WordChecker(wordValidator, log)

    /** [proved] says whether this connection has proved to be [playerId] (ADR-0133 §7). Without [puzzleId], the letter is for the current grid. */
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        proved: Boolean,
        position: Position,
        letter: Letter?,
        puzzleId: UUID? = null,
        turn: RaceTurn = RaceTurn.Immediate,
    ): UseCaseOutcome<Race> {
        if (!proved) return failure(UseCaseError.SessionSecretMismatch)
        var found: Race? = null
        val written =
            races.mutateRace(lobbyId) { race ->
                found = race
                val target =
                    puzzleId ?: race.lobby.game
                        ?.puzzle
                        ?.id
                target?.let { race.write(playerId, it, position, letter, clock.now()) }
            } ?: return found.droppedOrRefused(playerId, puzzleId)
        val writtenAt = written.lobby.lastActivityAt
        val event = LobbyEvent.CellUpdated(sessionId, position, letter, writtenAt)
        if (letter == null) return turn.run { success(written, listOf(event)) }

        val puzzle = written.lobby.game!!.puzzle
        val grid = written.grids.getValue(playerId)
        val verdict = words.check(lobbyId, puzzle, position, grid.entries.mapValues { it.value.letter }, grid.locked)
        val rejected = verdict.rejected.takeIf { it.isNotEmpty() }?.let { LobbyEvent.WordRejected(it, writtenAt) }
        return turn.run { lock(written, playerId, sessionId, verdict, listOfNotNull(event, rejected)) }
    }

    /** Checks again every full word of [playerId] not locked yet: the letters already there ask nothing by themselves. */
    suspend fun recheck(
        lobbyId: LobbyId,
        sessionId: SessionId,
        playerId: PlayerId,
        proved: Boolean,
        turn: RaceTurn = RaceTurn.Immediate,
    ): UseCaseOutcome<Race> {
        if (!proved) return failure(UseCaseError.SessionSecretMismatch)
        val race = races.findRace(lobbyId) ?: return failure(UseCaseError.InvalidState)
        val puzzle = race.lobby.game?.puzzle
        val grid = race.grids[playerId]
        if (grid?.finish != null) return success(race, listOf(LobbyEvent.AlreadySettled))
        if (puzzle == null || grid == null || grid.gaveUp) return success(race, emptyList())
        val verdict = words.check(lobbyId, puzzle, written = null, grid.entries.mapValues { it.value.letter }, grid.locked)
        return turn.run { lock(race, playerId, sessionId, verdict, emptyList()) }
    }

    /** Locks the right words of [verdict] if they are still there, in the race it was asked for, and adds what follows to [events]. */
    private suspend fun lock(
        checked: Race,
        playerId: PlayerId,
        sessionId: SessionId,
        verdict: WordVerdict,
        events: List<LobbyEvent>,
    ): UseCaseOutcome<Race> {
        val told = if (verdict.unanswered) events + LobbyEvent.WordsUnchecked else events
        if (verdict.correct.isEmpty()) return success(checked, told)
        val puzzleId =
            checked.lobby.game!!
                .puzzle.id
        var before = emptySet<Position>()
        val race =
            races.mutateRace(checked.lobby.id) { current ->
                before = current.grids[playerId]?.locked.orEmpty()
                current.lock(playerId, puzzleId, verdict.correct, clock.now())
            }
                ?: return success(
                    checked,
                    told + listOfNotNull(LobbyEvent.AlreadySettled.takeIf { before.containsAll(verdict.correct.keys) }),
                )
        val locked = LobbyEvent.WordLocked(race.grids.getValue(playerId).locked - before, playerId, race.lobby.lastActivityAt)
        return success(race, told + listOfNotNull(locked, finishOf(race, playerId, sessionId)))
    }

    private fun finishOf(
        race: Race,
        playerId: PlayerId,
        sessionId: SessionId,
    ): LobbyEvent? {
        val grid = race.grids.getValue(playerId)
        val finish = grid.finish ?: return null
        val durationMs = Duration.between(race.lobby.game!!.startedAt, finish.at).toMillis()
        // One game started, one game solved: the finishes after the win are not counted again.
        if (finish.rank == 1) {
            analyticsEventSink.record(
                AnalyticsEvent.GameSolved(race.lobby.gridConfig.toLabel(), race.lobby.players.size, durationMs),
                sessionId,
            )
        }
        val entries = grid.entries.mapValues { (_, entry) -> CellEntry(grid.player.sessionId, entry.letter, entry.writtenAt) }
        return LobbyEvent.GameSolved(durationMs, entries)
    }
}

/** What to answer when a rule did not apply: nothing for another puzzle or for a racer whose grid is as it should be, else a refusal. */
internal fun Race?.droppedOrRefused(
    playerId: PlayerId,
    puzzleId: UUID?,
): UseCaseOutcome<Race> =
    when {
        this == null -> failure(UseCaseError.InvalidState)
        puzzleId != null && puzzleId != lobby.game?.puzzle?.id -> success(this, emptyList())
        playerId in grids -> success(this, emptyList())
        !lobby.hasJoined(playerId) -> failure(UseCaseError.PlayerNotInLobby)
        else -> failure(UseCaseError.InvalidState)
    }
