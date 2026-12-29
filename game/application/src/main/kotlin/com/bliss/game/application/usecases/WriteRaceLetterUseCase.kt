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
            } ?: return droppedOrRefused(found, playerId, puzzleId)
        val writtenAt = written.lobby.lastActivityAt
        val events = mutableListOf<LobbyEvent>(LobbyEvent.CellUpdated(sessionId, position, letter, writtenAt))
        if (letter == null) return success(written, events)

        val puzzle = written.lobby.game!!.puzzle
        val grid = written.grids.getValue(playerId)
        val verdict = words.check(lobbyId, puzzle, position, grid.entries.mapValues { it.value.letter }, grid.locked)
        if (verdict.rejected.isNotEmpty()) events += LobbyEvent.WordRejected(verdict.rejected, writtenAt)
        if (verdict.correct.isEmpty()) return success(written, events)

        var before = emptySet<Position>()
        val race =
            races.mutateRace(lobbyId) { current ->
                before = current.grids[playerId]?.locked.orEmpty()
                current.lock(playerId, puzzle.id, verdict.correct, clock.now())
            } ?: return success(written, events)
        events += LobbyEvent.WordLocked(race.grids.getValue(playerId).locked - before, playerId, race.lobby.lastActivityAt)
        finishOf(race, playerId, sessionId)?.let { events += it }
        return success(race, events)
    }

    /** A letter that comes too early, for another puzzle or for a locked cell is dropped without a word. */
    private fun droppedOrRefused(
        race: Race?,
        playerId: PlayerId,
        puzzleId: UUID?,
    ): UseCaseOutcome<Race> =
        when {
            race == null -> failure(UseCaseError.InvalidState)
            puzzleId != null &&
                puzzleId !=
                race.lobby.game
                    ?.puzzle
                    ?.id
            -> success(race, emptyList())
            playerId in race.grids -> success(race, emptyList())
            !race.lobby.hasJoined(playerId) -> failure(UseCaseError.PlayerNotInLobby)
            else -> failure(UseCaseError.InvalidState)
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
