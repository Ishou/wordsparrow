package com.bliss.game.application.auth

import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId

/** Verifies __Secure-ws_session via identity-api whoami; returns null for missing/invalid cookie (fail-closed). */
interface CookieVerifier {
    /** Cached identity lookup; returns null on missing / invalid / unreachable. */
    suspend fun verify(rawCookieValue: String?): WhoAmI?

    /** Like [verify], but throws [IdentityUnavailableException] when identity-api gave no answer: the caller is then neither known nor anonymous. */
    suspend fun verifyOrThrow(rawCookieValue: String?): WhoAmI? = verify(rawCookieValue)

    /** Cache-bypassing identity lookup; refreshes cache on 200, invalidates on 401, fails closed on 5xx. */
    suspend fun verifyFresh(rawCookieValue: String?): WhoAmI?

    /** Like [verifyFresh], but throws [IdentityUnavailableException] when identity-api gave no answer. */
    suspend fun verifyFreshOrThrow(rawCookieValue: String?): WhoAmI? = verifyFresh(rawCookieValue)

    /** Drops every answer kept about [userId]. */
    fun forget(userId: UserId) = Unit
}

class IdentityUnavailableException : RuntimeException("identity-api gave no answer")

data class WhoAmI(
    val userId: UserId,
    val displayName: Pseudonym,
    val capabilities: Set<String> = emptySet(),
)
