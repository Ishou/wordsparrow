package com.bliss.game.api.auth

import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.IdentityUnavailableException
import com.bliss.game.application.auth.WhoAmI
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.createRouteScopedPlugin
import io.ktor.server.application.isHandled
import io.ktor.server.response.respond
import io.ktor.util.AttributeKey

/** Who calls, from the cookie; absent for an anonymous caller. */
internal val CALLER = AttributeKey<WhoAmI>("caller")

/** Reads [CALLER] before the handshake, and refuses it while nobody can tell: an account taken for a stranger would lose its seat. */
internal fun verifiedCaller(cookieVerifier: CookieVerifier) =
    createRouteScopedPlugin("VerifiedCaller") {
        onCall { call ->
            if (call.isHandled) return@onCall
            try {
                cookieVerifier.verifyOrThrow(call.request.cookies[CookieNames.SESSION])?.let { call.attributes.put(CALLER, it) }
            } catch (_: IdentityUnavailableException) {
                call.respond(HttpStatusCode.ServiceUnavailable)
            }
        }
    }
