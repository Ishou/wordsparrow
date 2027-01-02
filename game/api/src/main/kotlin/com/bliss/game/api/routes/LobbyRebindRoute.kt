package com.bliss.game.api.routes

import com.bliss.game.api.LobbyRooms
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.lobby.LobbyWriteCoordinator
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.post
import kotlinx.serialization.Serializable

@Serializable
data class RebindRequest(
    val anonSessionId: String,
)

@Serializable
data class UnbindRequest(
    val anonPseudonym: String,
)

/** Mounts rebind/unbind; cookie cached verify picks the lock key, fresh verify under the lock guards against stale-cache writes. */
fun Route.lobbyRebind(
    verifier: CookieVerifier,
    lobbies: LobbyRepository,
    coordinator: LobbyWriteCoordinator,
    secrets: SessionSecrets,
    groups: FriendGroupUseCases,
    rooms: LobbyRooms,
) {
    post("/v1/lobbies/players/rebind") {
        val rawCookie = call.request.cookies[CookieNames.SESSION]
        val cached = verifier.verify(rawCookie)
        if (cached == null) {
            return@post call.respond(HttpStatusCode.Unauthorized)
        }
        val req = call.receive<RebindRequest>()
        val anonSessionId = SessionId(req.anonSessionId)
        if (!secrets.accepts(anonSessionId, call.sessionSecret())) return@post call.respondSessionSecretMismatch()
        val rebound =
            try {
                coordinator.withUserLock(cached.userId) { conn ->
                    val fresh = verifier.verifyFresh(rawCookie)
                    if (fresh == null || fresh.userId != cached.userId) {
                        null
                    } else {
                        fresh to
                            lobbies.rebindAnonSeats(
                                conn = conn,
                                anonSessionId = anonSessionId,
                                userId = fresh.userId,
                                newPseudonym = fresh.displayName,
                            )
                    }
                }
            } catch (_: AccountDeletedException) {
                null
            }
        if (rebound == null) {
            return@post call.respond(HttpStatusCode.Unauthorized)
        }
        val (account, touched) = rebound
        touched.forEach {
            // Compares the connections with the seats: a tab opened as a guest comes back under the account.
            rooms.snapshot(it)
            rooms.changed(it)
        }
        // Once the lock has given its connection back: a second one taken under it empties the pool when many pages load.
        try {
            groups.signIn(GroupPlayer.Guest(anonSessionId), GroupPlayer.Account(account.userId), account.displayName)
        } catch (_: AccountDeletedException) {
            // The rebind above already committed and broadcast; the deletion event's own groups.erase(...) reconciles this race.
        }
        call.respond(HttpStatusCode.NoContent)
    }

    post("/v1/lobbies/players/unbind") {
        val rawCookie = call.request.cookies[CookieNames.SESSION]
        val cached = verifier.verify(rawCookie)
        if (cached == null) {
            return@post call.respond(HttpStatusCode.Unauthorized)
        }
        val req = call.receive<UnbindRequest>()
        val anonPseudonym = Pseudonym.of(req.anonPseudonym)
        val touched =
            coordinator.withUserLock(cached.userId) { conn ->
                val fresh = verifier.verifyFresh(rawCookie)
                if (fresh == null || fresh.userId != cached.userId) {
                    null
                } else {
                    lobbies.unbindUserSeats(
                        conn = conn,
                        userId = fresh.userId,
                        anonPseudonym = anonPseudonym,
                    )
                }
            }
        if (touched == null) {
            return@post call.respond(HttpStatusCode.Unauthorized)
        }
        touched.forEach { rooms.changed(it) }
        call.respond(HttpStatusCode.NoContent)
    }
}
