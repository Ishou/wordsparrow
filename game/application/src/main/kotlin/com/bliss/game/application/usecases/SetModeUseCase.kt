package com.bliss.game.application.usecases

import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId

/** Owner-only, WAITING-only: a shared game or a race, kept for the next games of the lobby (ADR-0133 §1). */
class SetModeUseCase(
    private val repo: LobbyRepository,
    private val clock: Clock,
) {
    suspend operator fun invoke(
        lobbyId: LobbyId,
        sessionId: SessionId,
        mode: LobbyMode,
        userId: UserId? = null,
    ): UseCaseOutcome<Lobby> {
        var refusal: UseCaseError? = null
        val updated =
            repo.mutate(lobbyId) { lobby ->
                refusal =
                    when {
                        !lobby.isCurrentOwner(sessionId, userId) -> UseCaseError.NotOwner
                        lobby.state != LobbyLifecycleState.WAITING -> UseCaseError.InvalidState
                        else -> null
                    }
                if (refusal == null) lobby.copy(mode = mode, lastActivityAt = clock.now()) else lobby
            } ?: return failure(UseCaseError.LobbyNotFound)
        return refusal?.let(::failure) ?: success(updated, listOf(LobbyEvent.ModeChanged(mode)))
    }
}
