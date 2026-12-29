package com.bliss.game.api

import com.bliss.game.api.dto.RaceDto
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.mapper.seenBy
import com.bliss.game.api.mapper.toDto
import com.bliss.game.api.routes.toLobbyStateFrame
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import io.ktor.server.websocket.DefaultWebSocketServerSession
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import java.util.concurrent.ConcurrentHashMap

/** Tells the players of a lobby where it is, one frame at a time and from what is stored just then (ADR-0133 §3). */
class LobbyRooms(
    private val lobbies: LobbyRepository,
    private val races: RaceRepository,
    private val sessions: SessionManager,
) {
    private class Room {
        val turn = Mutex()

        // Changed only inside the map's compute, which decides when the room may go.
        var users = 0
    }

    private val rooms = ConcurrentHashMap<LobbyId, Room>()

    /** Sends the lobby to all its connections, each with what it may see. */
    suspend fun snapshot(lobbyId: LobbyId) =
        inTurn(lobbyId) {
            snapshotFor(lobbyId)?.let { frameFor -> sessions.sendEach(lobbyId, frameFor) }
        }

    /** Sends the lobby to [session] alone. */
    suspend fun snapshotTo(
        lobbyId: LobbyId,
        session: DefaultWebSocketServerSession,
    ) = inTurn(lobbyId) {
        snapshotFor(lobbyId)?.let { frameFor -> sessions.sendTo(lobbyId, session, frameFor(sessions.recipientOf(lobbyId, session))) }
    }

    /** Tells everybody where every racer is; does nothing outside a race. */
    suspend fun changed(lobbyId: LobbyId) =
        inTurn(lobbyId) { race(lobbyId)?.let { sessions.broadcast(lobbyId, ServerToClientFrame.RaceState(it)) } }

    /** What the race of [lobbyId] shows; null outside a race. */
    suspend fun race(lobbyId: LobbyId): RaceDto? = races.findRace(lobbyId)?.toDto(sessions.provedPlayers(lobbyId), nextStartAt = null)

    private suspend fun <T> inTurn(
        lobbyId: LobbyId,
        block: suspend () -> T,
    ): T {
        val room = rooms.compute(lobbyId) { _, room -> (room ?: Room()).also { it.users++ } }!!
        try {
            // Once a change is stored the others must hear of it, even if the connection that made it is gone.
            return withContext(NonCancellable) { room.turn.withLock { block() } }
        } finally {
            rooms.computeIfPresent(lobbyId) { _, _ ->
                room.users--
                room.takeUnless { it.users == 0 }
            }
        }
    }

    private suspend fun snapshotFor(lobbyId: LobbyId): ((Recipient?) -> ServerToClientFrame)? {
        val race = races.findRace(lobbyId)
        val lobby = race?.lobby ?: lobbies.findById(lobbyId) ?: return null
        sessions.markRace(lobbyId, lobby.mode == LobbyMode.RACE)
        val presence = sessions.getPresence(lobbyId)
        if (race == null) return lobby.toLobbyStateFrame(presence).let { frame -> { frame } }
        val shown = race.toDto(sessions.provedPlayers(lobbyId), nextStartAt = null)
        // Letters go to their own player only, once this connection has proved to be that player (ADR-0133 §7).
        return { to -> race.seenBy(to?.takeIf { it.proved }?.playerId).toLobbyStateFrame(presence, shown) }
    }
}
