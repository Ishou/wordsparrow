package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.SessionSecret
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant

class SessionSecretsTest {
    private val hashes = mutableMapOf<SessionId, String>()
    private val secrets = SessionSecrets(MapSecrets(hashes))
    private val secret = SessionSecret("a".repeat(64))

    @Test
    fun `the reserved session id is refused and nothing is remembered for it`() =
        runTest {
            for (sent in listOf(null, secret)) {
                assertThat(secrets.accepts(SessionId.ANON, sent)).isFalse()
                assertThat(secrets.acceptsAndRemembers(SessionId.ANON, sent)).isFalse()
            }
            assertThat(hashes).isEmpty()
        }

    @Test
    fun `the reserved session id is refused even with a remembered secret`() =
        runTest {
            val player = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b")
            assertThat(secrets.acceptsAndRemembers(player, secret)).isTrue()
            hashes[SessionId.ANON] = hashes.getValue(player)

            assertThat(secrets.accepts(SessionId.ANON, secret)).isFalse()
            assertThat(secrets.acceptsAndRemembers(SessionId.ANON, secret)).isFalse()
        }
}

private class MapSecrets(
    private val hashes: MutableMap<SessionId, String>,
) : SessionSecretRepository {
    override suspend fun find(sessionId: SessionId): String? = hashes[sessionId]

    override suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String = hashes.getOrPut(sessionId) { hash }

    override suspend fun forget(sessionId: SessionId) {
        hashes.remove(sessionId)
    }

    override suspend fun forgetUnseated(cutoff: Instant): Int = 0
}
