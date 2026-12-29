package com.bliss.identity.api

import assertk.assertThat
import assertk.assertions.isEqualTo
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.hours

@OptIn(ExperimentalCoroutinesApi::class)
class DailyTaskTest {
    @Test
    fun `runs at once, then every day`() =
        runTest {
            var runs = 0
            backgroundScope.launchDaily("test") { ++runs }
            runCurrent()
            assertThat(runs).isEqualTo(1)
            advanceTimeBy(23.hours)
            assertThat(runs).isEqualTo(1)
            advanceTimeBy(2.hours)
            assertThat(runs).isEqualTo(2)
        }

    @Test
    fun `a failure is tried again an hour later`() =
        runTest {
            var runs = 0
            backgroundScope.launchDaily("test") { if (++runs == 1) error("database down") else 0 }
            runCurrent()
            advanceTimeBy(2.hours)
            assertThat(runs).isEqualTo(2)
        }
}
