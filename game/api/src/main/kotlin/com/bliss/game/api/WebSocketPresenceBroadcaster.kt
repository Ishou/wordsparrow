package com.bliss.game.api

import com.bliss.game.api.routes.publish
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.PresenceBroadcaster
import com.bliss.game.domain.LobbyId

/** Routes [LobbyEvent] presence edges through the shared [publish]. */
class WebSocketPresenceBroadcaster(
    private val sessions: SessionManager,
) : PresenceBroadcaster {
    override suspend fun broadcast(
        lobbyId: LobbyId,
        event: LobbyEvent,
    ) {
        sessions.publish(lobbyId, listOf(event))
    }
}
