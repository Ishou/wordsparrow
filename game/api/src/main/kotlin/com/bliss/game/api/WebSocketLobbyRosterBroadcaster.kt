package com.bliss.game.api

import com.bliss.game.application.ports.LobbyRosterBroadcaster
import com.bliss.game.domain.LobbyId
import kotlinx.coroutines.CancellationException
import org.slf4j.LoggerFactory

/** ADR-0049 roster fan-out: sends every connected socket a fresh snapshot, whether the host is gone, then the standings of a race; silently skips missing lobbies. */
class WebSocketLobbyRosterBroadcaster(
    private val rooms: LobbyRooms,
) : LobbyRosterBroadcaster {
    private val log = LoggerFactory.getLogger(WebSocketLobbyRosterBroadcaster::class.java)

    override suspend fun notifyRosterChanged(lobbyId: LobbyId) {
        try {
            rooms.snapshot(lobbyId)
            rooms.tellIfWithoutHost(lobbyId)
            rooms.changed(lobbyId)
        } catch (cancellation: CancellationException) {
            throw cancellation
        } catch (cause: Exception) {
            // The change is stored: a lobby that cannot be read must not keep the others from hearing of theirs.
            log.warn("lobby.roster_notice_failed lobbyId={} error={}", lobbyId.value, cause.javaClass.simpleName)
        }
    }
}
