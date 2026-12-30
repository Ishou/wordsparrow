package com.bliss.game.application.ports

import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyLifecycleState
import java.time.Instant

/** The lobbies that the cleanup deletes once nothing has happened in them for a while (ADR-0055 §c, ADR-0098 §4). */
enum class IdleLobbies {
    WAITING,

    /** Finished, unless an account owns them or has a seat there. */
    COMPLETED,

    /** Not finished, and no account owns them. */
    OWNERLESS,
    IN_PROGRESS,
    ;

    fun covers(
        lobby: Lobby,
        cutoff: Instant,
    ): Boolean =
        !lobby.lastActivityAt.isAfter(cutoff) &&
            when (this) {
                WAITING -> lobby.state == LobbyLifecycleState.WAITING
                COMPLETED ->
                    lobby.state == LobbyLifecycleState.COMPLETED && lobby.isOwnerless() && lobby.players.values.none { it.userId != null }
                OWNERLESS -> lobby.state != LobbyLifecycleState.COMPLETED && lobby.isOwnerless()
                IN_PROGRESS -> lobby.state == LobbyLifecycleState.IN_PROGRESS
            }
}
