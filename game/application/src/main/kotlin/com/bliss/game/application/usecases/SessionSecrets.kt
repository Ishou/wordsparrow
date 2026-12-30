package com.bliss.game.application.usecases

import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.SessionSecret
import java.security.MessageDigest

/**
 * Checks the secret of an anonymous session. A session that never sent one is
 * accepted without it, so tabs opened before the secret existed keep working.
 * The reserved session id is always refused.
 */
class SessionSecrets(
    private val repo: SessionSecretRepository,
) {
    /** True when [secret] is the one remembered for [sessionId], or when none is. */
    suspend fun accepts(
        sessionId: SessionId,
        secret: SessionSecret?,
    ): Boolean = !sessionId.isReserved() && matches(repo.find(sessionId), secret)

    /** Like [accepts], and remembers [secret] when the session has none. */
    suspend fun acceptsAndRemembers(
        sessionId: SessionId,
        secret: SessionSecret?,
    ): Boolean =
        when {
            secret == null || sessionId.isReserved() -> accepts(sessionId, secret)
            else -> matches(repo.remember(sessionId, secret.hash()), secret)
        }

    suspend fun forget(sessionId: SessionId) = repo.forget(sessionId)

    private fun matches(
        remembered: String?,
        secret: SessionSecret?,
    ): Boolean =
        when {
            remembered == null -> true
            secret == null -> false
            else -> MessageDigest.isEqual(remembered.toByteArray(), secret.hash().toByteArray())
        }

    private fun SessionSecret.hash(): String =
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray()).joinToString("") { "%02x".format(it) }
}
