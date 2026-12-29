package com.bliss.game.api

import com.bliss.game.application.ports.LobbyRosterBroadcaster
import com.bliss.game.domain.LobbyId

/** ADR-0049 roster fan-out: sends every connected socket a fresh snapshot, then the standings of a race; silently skips missing lobbies. */
class WebSocketLobbyRosterBroadcaster(
    private val rooms: LobbyRooms,
) : LobbyRosterBroadcaster {
    override suspend fun notifyRosterChanged(lobbyId: LobbyId) {
        rooms.snapshot(lobbyId)
        rooms.changed(lobbyId)
    }
}
