package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId

/** Owner-only: frees the seat of another player and changes the code in one write, even when that seat is already free (ADR-0029, amendment 2026-12-30). */
class RemovePlayerUseCase(
    private val lobbies: LobbyRepository,
    private val races: RaceRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        userId: UserId?,
        removed: PlayerId,
    ): UseCaseOutcome<Lobby> {
        val newCode = mintUniqueCode(lobbies)
        var refusal: UseCaseError? = null
        var seat: Player? = null

        fun allowed(lobby: Lobby): Boolean {
            refusal =
                when {
                    !lobby.isCurrentOwner(sessionId, userId) -> UseCaseError.NotOwner
                    removed == PlayerId.of(userId, sessionId) -> UseCaseError.InvalidState
                    else -> null
                }
            seat = lobby.players[removed]
            return refusal == null
        }
        val updated =
            races
                .mutateRace(lobbyId) { race -> if (allowed(race.lobby)) race.removing(removed, newCode, clock.now()) else null }
                ?.lobby
                ?: lobbies.mutate(lobbyId) { lobby -> if (allowed(lobby)) lobby.removing(removed, newCode, clock.now()) else lobby }
                ?: return failure(UseCaseError.LobbyNotFound)
        refusal?.let { return failure(it) }
        val left = seat?.let { LobbyEvent.PlayerLeft(it.sessionId, it.playerId) }
        return success(updated, listOfNotNull(left, LobbyEvent.CodeRotated(newCode)))
    }
}
