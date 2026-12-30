package com.bliss.game.infrastructure.events

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.game.application.ports.WebSocketRevocationBroadcaster
import com.bliss.game.domain.UserId
import io.nats.client.Nats
import io.nats.client.api.StreamConfiguration
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.Test
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.utility.DockerImageName
import java.time.Duration
import java.util.UUID
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import kotlin.time.Duration.Companion.milliseconds

class UserDeletedListenerIT {
    private class Server(
        url: String,
    ) : WebSocketRevocationBroadcaster,
        AutoCloseable {
        val closed = LinkedBlockingQueue<UserId>()
        private val connection = Nats.connect(url)
        private val listener = UserDeletedListener(connection, this, settle = 1.milliseconds)

        init {
            listener.start()
            connection.flush(Duration.ofSeconds(5))
        }

        override suspend fun disconnectAllForUser(userId: UserId) {
            closed += userId
        }

        override fun close() {
            listener.close()
            connection.close()
        }
    }

    @Test
    fun `every server hears of a deleted account, even after an event it cannot read`() {
        val url = System.getenv("TEST_NATS_URL")
        if (url != null) return heardByAll(url)
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        GenericContainer(DockerImageName.parse("nats:2.10-alpine"))
            .withCommand("-js")
            .withExposedPorts(4222)
            .waitingFor(Wait.forLogMessage(".*Server is ready.*", 1))
            .use {
                it.start()
                heardByAll("nats://${it.host}:${it.getMappedPort(4222)}")
            }
    }

    private fun heardByAll(url: String) {
        val user = UUID.randomUUID().toString()
        Nats.connect(url).use { identity ->
            val stream = StreamConfiguration.builder().name("WORDSPARROW_USER_EVENTS").subjects("wordsparrow.user.>")
            runCatching { identity.jetStreamManagement().addStream(stream.build()) }
            Server(url).use { former ->
                Server(url).use { next ->
                    identity.jetStream().publish(UserEventSubscribers.SUBJECT_DELETED, "{}".toByteArray())
                    val event = """{"userId":"$user","deletedAt":"2026-12-30T00:00:00Z"}"""
                    identity.jetStream().publish(UserEventSubscribers.SUBJECT_DELETED, event.toByteArray())
                    for (server in listOf(former, next)) assertThat(server.closed.poll(10, TimeUnit.SECONDS)).isEqualTo(UserId(user))
                }
            }
        }
    }
}
