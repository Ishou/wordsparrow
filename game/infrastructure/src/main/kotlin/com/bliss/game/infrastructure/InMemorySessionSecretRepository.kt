package com.bliss.game.infrastructure

import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.SessionId
import java.util.concurrent.ConcurrentHashMap

class InMemorySessionSecretRepository : SessionSecretRepository {
    private val hashes = ConcurrentHashMap<SessionId, String>()

    override suspend fun find(sessionId: SessionId): String? = hashes[sessionId]

    override suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String = hashes.putIfAbsent(sessionId, hash) ?: hash

    override suspend fun forget(sessionId: SessionId) {
        hashes.remove(sessionId)
    }
}
