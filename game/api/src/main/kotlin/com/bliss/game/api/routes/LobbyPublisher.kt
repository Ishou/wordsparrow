package com.bliss.game.api.routes

import com.bliss.game.api.Recipient
import com.bliss.game.api.SessionManager
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId

/** The one way out for events: who receives each of them is decided here. */
internal suspend fun SessionManager.publish(
    lobbyId: LobbyId,
    events: List<LobbyEvent>,
) {
    for (event in events) event.toFrameOrNull()?.let { broadcast(lobbyId, it) }
}

/** For what only [playerId] may know: the connections that have proved to be them (ADR-0133 §7). */
internal suspend fun SessionManager.publishTo(
    lobbyId: LobbyId,
    playerId: PlayerId,
    events: List<LobbyEvent>,
) {
    for (event in events) {
        val frame = event.toFrameOrNull() ?: continue
        sendEach(lobbyId) { to -> frame.takeIf { to == Recipient(playerId, proved = true) } }
    }
}

/** The one way out for snapshots sent to a whole lobby. */
internal suspend fun SessionManager.publishSnapshot(lobby: Lobby) = broadcast(lobby.id, lobby.toLobbyStateFrame(getPresence(lobby.id)))
