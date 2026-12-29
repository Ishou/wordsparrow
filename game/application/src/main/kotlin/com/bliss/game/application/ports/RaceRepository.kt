package com.bliss.game.application.ports

import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.Race

/**
 * The lobby and the private grids of a race, under the same lock as [LobbyRepository.mutate].
 * A lobby written through [LobbyRepository] takes its grids along, by the rule of [Race.after].
 */
interface RaceRepository {
    /** Returns the new race, or null, with nothing written, when [id] is not a race or [mutator] returns null. */
    suspend fun mutateRace(
        id: LobbyId,
        mutator: (Race) -> Race?,
    ): Race?

    suspend fun findRace(id: LobbyId): Race? {
        var found: Race? = null
        mutateRace(id) { race ->
            found = race
            null
        }
        return found
    }
}
