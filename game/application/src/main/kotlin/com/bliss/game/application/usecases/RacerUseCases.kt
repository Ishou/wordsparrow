package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Race
import java.util.UUID

/** Gives a seated player their grid until the race is won (ADR-0133 §5). To call after each join, once they count among the racers: a start at that moment would leave them out. */
class EnterRaceUseCase(
    private val races: RaceRepository,
) {
    /** The race as it is afterwards, whether or not the player got a grid; null when the lobby is not a race. */
    suspend operator fun invoke(
        lobbyId: LobbyId,
        playerId: PlayerId,
        proved: Boolean,
    ): Race? {
        var found: Race? = null
        val entered =
            races.mutateRace(lobbyId) { race ->
                found = race
                if (proved) race.enter(playerId) else null
            }
        return entered ?: found
    }
}

/** Ends the race of one player, for good (ADR-0133, amendment 2026-12-29). Once finished or given up, or for another puzzle, it is dropped. */
class GiveUpRaceUseCase(
    private val races: RaceRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        playerId: PlayerId,
        proved: Boolean,
        puzzleId: UUID,
    ): UseCaseOutcome<Race> {
        if (!proved) return failure(UseCaseError.SessionSecretMismatch)
        var found: Race? = null
        val race =
            races.mutateRace(lobbyId) { current ->
                found = current
                current.giveUp(playerId, puzzleId, clock.now())
            } ?: return found.droppedOrRefused(playerId, puzzleId)
        return success(race, emptyList())
    }
}
