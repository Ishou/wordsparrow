package com.bliss.game.application.usecases

import com.bliss.game.application.ports.AnalyticsEventSink
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.analytics.AnalyticsEvent
import java.util.UUID

/** Starts a race, the first or the next one (ADR-0133 §5). `racers`, the players present who have proved who they are, runs under the lobby's lock: it must only read memory. */
class StartRaceUseCase(
    private val races: RaceRepository,
    private val puzzleProvider: PuzzleProvider,
    private val clock: Clock,
    private val analyticsEventSink: AnalyticsEventSink = AnalyticsEventSink.Noop,
) {
    /** The host starts. [ended] names the puzzle of the race it ends, required while nobody has won. */
    suspend fun byHost(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId?,
        ended: UUID?,
        turn: RaceTurn = RaceTurn.Immediate,
        racers: () -> Set<PlayerId>,
    ): UseCaseOutcome<Race> =
        start(lobbyId, ended, racers, turn) { race -> UseCaseError.NotOwner.takeUnless { race.lobby.isCurrentOwner(sessionId, userId) } }

    /** The countdown after the race on [ended] is over: starts only if it could begin again now. */
    suspend fun byCountdown(
        lobbyId: LobbyId,
        ended: UUID,
        turn: RaceTurn = RaceTurn.Immediate,
        racers: () -> Set<PlayerId>,
    ): UseCaseOutcome<Race> =
        start(lobbyId, ended, racers, turn) { race ->
            UseCaseError.InvalidState.takeIf { race.nextStartAt(null, RaceEvent.ABSENCE, racers(), clock.now()) == null }
        }

    private suspend fun start(
        lobbyId: LobbyId,
        ended: UUID?,
        racers: () -> Set<PlayerId>,
        turn: RaceTurn,
        refusal: (Race) -> UseCaseError?,
    ): UseCaseOutcome<Race> {
        val current = races.findRace(lobbyId) ?: return failure(UseCaseError.InvalidState)
        refusal(current)?.let { return failure(it) }
        if (!current.canStart(racers(), ended)) return failure(UseCaseError.InvalidState)
        val lobby = current.lobby
        // Fetched outside the lock, so everything is checked again under it.
        val puzzle = puzzleProvider.fetch(lobby.gridConfig.width, lobby.gridConfig.height, lobby.ownerSessionId)
        return turn.run { commit(lobbyId, puzzle, ended, racers, refusal) }
    }

    private suspend fun commit(
        lobbyId: LobbyId,
        puzzle: GamePuzzle,
        ended: UUID?,
        racers: () -> Set<PlayerId>,
        refusal: (Race) -> UseCaseError?,
    ): UseCaseOutcome<Race> {
        var refused: UseCaseError? = null
        val race =
            races.mutateRace(lobbyId) { race ->
                refused = refusal(race)
                if (refused == null) race.start(puzzle, racers(), clock.now(), ended) else null
            } ?: return failure(refused ?: UseCaseError.InvalidState)
        analyticsEventSink.record(AnalyticsEvent.GameStarted(race.lobby.gridConfig.toLabel(), race.grids.size), race.lobby.ownerSessionId)
        return success(race, listOf(LobbyEvent.GameStarted(race.lobby.game!!)))
    }
}
