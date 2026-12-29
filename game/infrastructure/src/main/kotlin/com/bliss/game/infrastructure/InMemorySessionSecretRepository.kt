package com.bliss.game.infrastructure

import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.SessionId
import java.time.Instant
import java.util.concurrent.ConcurrentHashMap

class InMemorySessionSecretRepository : SessionSecretRepository {
    private val hashes = ConcurrentHashMap<SessionId, String>()

    fun knows(sessionId: SessionId): Boolean = hashes.containsKey(sessionId)

    override suspend fun find(sessionId: SessionId): String? = hashes[sessionId]

    override suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String = hashes.putIfAbsent(sessionId, hash) ?: hash

    override suspend fun forget(sessionId: SessionId) {
        hashes.remove(sessionId)
    }

    /** Nothing to purge: this store lives as long as the process and does not know the seats. */
    override suspend fun forgetUnseated(cutoff: Instant): Int = 0
}
