package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import com.bliss.grid.domain.model.Grid
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID

class EraseUserDataUseCaseTest {
    @Test
    fun `erases the hints, verifications and grids of that player only`() =
        runTest {
            val hints = InMemoryHintUsageRepository()
            val verifications = InMemoryVerifyUsageRepository()
            val puzzle = UUID.randomUUID()
            val leaving = UUID.randomUUID()
            val staying = UUID.randomUUID()
            val authored = InMemoryAuthoredPuzzleRepository()
            val now = Instant.parse("2026-06-30T12:00:00Z")
            for (user in listOf(leaving, staying)) {
                InMemoryHintWriteCoordinator().withUserLock(user) { conn ->
                    hints.trySpend(conn, puzzle, user, 3, Duration.ofMinutes(10), now)
                    verifications.tryRecord(conn, puzzle, user, now)
                    authored.create(
                        conn,
                        AuthoredPuzzle(UUID.randomUUID(), user, "Camille", emptyList(), Grid.fromPlacements(1, 1, emptyList()), now),
                    )
                }
            }
            val erase =
                EraseUserDataUseCase(
                    hints,
                    verifications,
                    InMemoryCustomPuzzleRepository(InMemoryPuzzleRepository()),
                    authored,
                    null,
                )

            assertThat(erase.execute(leaving)).isEqualTo(3)
            assertThat(erase.execute(leaving)).isEqualTo(0)
            assertThat(verifications.cooldownFor(puzzle, leaving, now).allowed).isEqualTo(true)
            assertThat(verifications.cooldownFor(puzzle, staying, now).allowed).isEqualTo(false)
            assertThat(authored.listByOwner(staying, 10).size).isEqualTo(1)
        }
}
