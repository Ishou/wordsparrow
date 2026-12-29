package com.bliss.grid.application.puzzle

import assertk.assertThat
import assertk.assertions.isEqualTo
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.async
import kotlinx.coroutines.cancelAndJoin
import kotlinx.coroutines.delay
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.currentTime
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import java.util.UUID
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class GenerationSlotsTest {
    private val slots = GenerationSlots()

    /** What became of a search of [length], and when it was answered on the virtual clock. */
    private fun TestScope.search(
        length: Duration,
        account: UUID = UUID.randomUUID(),
    ) = async {
        val outcome =
            slots.withSlot(account, refused = { it.name }) {
                delay(length)
                "found"
            }
        outcome to currentTime
    }

    @Test
    fun `a third search waits ten seconds for a place, then is refused`() =
        runTest {
            val running = List(2) { search(20.seconds) }
            val third = search(1.seconds)

            assertThat(third.await()).isEqualTo("SERVER_BUSY" to 10_000L)
            assertThat(running.map { it.await() }).isEqualTo(List(2) { "found" to 20_000L })
        }

    @Test
    fun `a third search starts as soon as a place is free`() =
        runTest {
            search(20.seconds)
            search(4.seconds)

            assertThat(search(1.seconds).await()).isEqualTo("found" to 5_000L)
        }

    @Test
    fun `a second search of the same account is refused at once`() =
        runTest {
            val account = UUID.randomUUID()
            search(4.seconds, account)

            assertThat(search(1.seconds, account).await()).isEqualTo("ACCOUNT_BUSY" to 0L)
        }

    @Test
    fun `refused and failed searches keep neither their place nor their account`() =
        runTest {
            val refused = UUID.randomUUID()
            repeat(2) { search(11.seconds) }
            search(1.seconds, refused).await()
            delay(2.seconds)
            repeat(3) {
                assertThrows<IllegalStateException> { slots.withSlot(refused, refused = { "refused" }) { error("search failed") } }
            }

            assertThat(List(2) { search(1.seconds) }.map { it.await().first }).isEqualTo(listOf("found", "found"))
        }

    @Test
    fun `searches cancelled while they run or wait give everything back`() =
        runTest {
            val waiting = UUID.randomUUID()
            val running = List(2) { search(60.seconds) }
            val third = search(1.seconds, waiting)
            delay(2.seconds)
            (running + third).forEach { it.cancelAndJoin() }

            assertThat(search(1.seconds, waiting).await()).isEqualTo("found" to 3_000L)
            assertThat(List(2) { search(1.seconds) }.map { it.await() }).isEqualTo(List(2) { "found" to 4_000L })
        }
}
