package com.bliss.game.application.ports

import com.bliss.game.domain.SessionId
import java.time.Instant

interface SessionSecretRepository {
    /** Hash remembered for [sessionId], null when it never sent a secret. */
    suspend fun find(sessionId: SessionId): String?

    /** Atomically remembers [hash] if [sessionId] has none; returns the hash remembered afterwards. */
    suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String

    suspend fun forget(sessionId: SessionId)

    /** Forgets every session remembered before [cutoff] that holds neither a seat nor a race grid; returns how many. */
    suspend fun forgetUnseated(cutoff: Instant): Int
}
