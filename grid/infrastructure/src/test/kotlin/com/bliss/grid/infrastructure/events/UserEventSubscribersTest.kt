package com.bliss.grid.infrastructure.events

import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.infrastructure.persistence.InMemoryAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintUsageRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryVerifyUsageRepository
import io.nats.client.Message
import io.nats.client.impl.NatsJetStreamMetaData
import io.nats.client.impl.NatsMessage
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import java.lang.reflect.Proxy
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

class UserEventSubscribersTest {
    private val leaving = UUID.randomUUID()
    private val authored = InMemoryAuthoredPuzzleRepository()
    private val erase =
        EraseUserDataUseCase(
            InMemoryHintUsageRepository(),
            InMemoryVerifyUsageRepository(),
            InMemoryCustomPuzzleRepository(InMemoryPuzzleRepository()),
            authored,
            null,
        )

    private fun storeGrid() =
        runBlocking {
            InMemoryHintWriteCoordinator().withUserLock(leaving) { conn ->
                val grid = Grid.fromPlacements(1, 1, emptyList())
                authored.create(conn, AuthoredPuzzle(UUID.randomUUID(), leaving, "Camille", emptyList(), grid, PUBLISHED))
            }
        }

    /** What the broker is told: "ack", or how long to wait before the next delivery. */
    private fun deliver(
        count: Int,
        after: Duration,
        payload: String = """{"userId":"$leaving","deletedAt":"$PUBLISHED"}""",
    ): String {
        val answers = mutableListOf<String>()
        val nanos = PUBLISHED.epochSecond * 1_000_000_000
        val delivery =
            object : NatsMessage("s", "\$JS.ACK.stream.durable.$count.1.1.$nanos.0", ByteArray(0)) {
                override fun isJetStream() = true
            }
        val message =
            external<Message> { method, args ->
                when (method) {
                    "getData" -> payload.toByteArray()
                    "metaData" -> NatsJetStreamMetaData(delivery)
                    "ack" -> null.also { answers += "ack" }
                    "nakWithDelay" -> null.also { answers += "${args[0]}" }
                    else -> error("not expected: $method")
                }
            }
        val clock = Clock.fixed(PUBLISHED + after, ZoneOffset.UTC)
        UserEventSubscribers(external { method, _ -> error("not expected: $method") }, erase, clock = clock).onUserDeleted(message)
        return answers.single()
    }

    private inline fun <reified T : Any> external(crossinline answer: (String, Array<out Any?>) -> Any?): T =
        Proxy.newProxyInstance(T::class.java.classLoader, arrayOf(T::class.java)) { _, method, args ->
            answer(method.name, args.orEmpty())
        } as T

    @Test
    fun `a grid stored just after the first erasure goes with the second`() {
        storeGrid()
        assertThat(deliver(1, after = Duration.ofSeconds(5))).isEqualTo("PT1M55S")
        assertThat(authored.listByOwner(leaving, 10)).isEmpty()

        storeGrid()
        assertThat(deliver(2, after = Duration.ofMinutes(2))).isEqualTo("ack")
        assertThat(authored.listByOwner(leaving, 10)).isEmpty()
    }

    @Test
    fun `a deletion date that is absent, unreadable or wrong changes nothing`() {
        for (date in listOf(null, "yesterday", "1999-01-01T00:00:00Z", "2999-01-01T00:00:00Z")) {
            val payload = """{"userId":"$leaving"${date?.let { ""","deletedAt":"$it"""" }.orEmpty()}}"""
            storeGrid()
            assertThat(deliver(1, after = Duration.ZERO, payload)).isEqualTo("PT2M")
            assertThat(authored.listByOwner(leaving, 10)).isEmpty()
            assertThat(deliver(2, after = Duration.ofMinutes(2), payload)).isEqualTo("ack")
        }
    }

    @Test
    fun `clocks that disagree cannot make it wait longer, nor for ever`() {
        val behind = Duration.ofHours(-1)

        assertThat((1..5).map { deliver(it, after = behind) }).isEqualTo(listOf("PT2M", "PT2M", "PT2M", "ack", "ack"))
    }

    @Test
    fun `a failed erasure is tried again, later and later, and still followed by a second one`() {
        val unreadable = """{"userId":"nobody"}"""
        storeGrid()

        assertThat((1..5).map { deliver(it, after = Duration.ofSeconds(1), unreadable) })
            .isEqualTo(listOf("PT10S", "PT1M", "PT10M", "PT1H", "PT10S"))
        assertThat(authored.listByOwner(leaving, 10)).hasSize(1)
        assertThat(deliver(3, after = Duration.ofSeconds(70))).isEqualTo("PT50S")
        assertThat(authored.listByOwner(leaving, 10)).isEmpty()
    }

    private companion object {
        val PUBLISHED: Instant = Instant.parse("2026-12-29T15:30:00Z")
    }
}
