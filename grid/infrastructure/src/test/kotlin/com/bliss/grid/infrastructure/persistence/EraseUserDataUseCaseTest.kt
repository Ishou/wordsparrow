package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID

class EraseUserDataUseCaseTest {
    @Test
    fun `erases the hint and verification history of that player only`() =
        runTest {
            val hints = InMemoryHintUsageRepository()
            val verifications = InMemoryVerifyUsageRepository()
            val puzzle = UUID.randomUUID()
            val leaving = UUID.randomUUID()
            val staying = UUID.randomUUID()
            val now = Instant.parse("2026-06-30T12:00:00Z")
            for (user in listOf(leaving, staying)) {
                InMemoryHintWriteCoordinator().withUserLock(user) { conn ->
                    hints.trySpend(conn, puzzle, user, 3, Duration.ofMinutes(10), now)
                    verifications.tryRecord(conn, puzzle, user, now)
                }
            }
            val erase = EraseUserDataUseCase(hints, verifications, InMemoryCustomPuzzleRepository(InMemoryPuzzleRepository()), null)

            assertThat(erase.execute(leaving)).isEqualTo(2)
            assertThat(erase.execute(leaving)).isEqualTo(0)
            assertThat(verifications.cooldownFor(puzzle, leaving, now).allowed).isEqualTo(true)
            assertThat(verifications.cooldownFor(puzzle, staying, now).allowed).isEqualTo(false)
        }
}
