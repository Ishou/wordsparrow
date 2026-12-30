package com.bliss.game.api

import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.routes.ROUTE_JSON
import com.bliss.game.api.routes.toErrorFrame
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.ports.WebSocketRevocationBroadcaster
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.domain.UserId
import org.slf4j.LoggerFactory

/** Ends what this server holds of a user: identity's answers about them, and their connections. */
class WebSocketRevocationBroadcasterAdapter(
    private val sessions: SessionManager,
    private val cookies: CookieVerifier,
) : WebSocketRevocationBroadcaster {
    private val log = LoggerFactory.getLogger(WebSocketRevocationBroadcasterAdapter::class.java)

    override suspend fun disconnectAllForUser(userId: UserId) {
        // First, so that a page that comes back is asked about again.
        cookies.forget(userId)
        val closed = sessions.closeAllForUser(userId, NO_SEAT)
        if (closed > 0) {
            log.info("ws.revoke.user.deleted userId={} closed_sockets={}", userId.value, closed)
        }
    }

    private companion object {
        // A page comes back after any close, and stops at the answer given to whoever has neither a seat nor the code.
        val NO_SEAT: String = ROUTE_JSON.encodeToString(ServerToClientFrame.serializer(), UseCaseError.WrongCode.toErrorFrame())
    }
}
