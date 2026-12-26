package com.bliss.identity.infrastructure.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.identity.application.ports.ProgressPosition
import com.bliss.identity.application.usecases.ListProgressChangesQuery
import com.bliss.identity.application.usecases.ListProgressChangesUseCase
import com.bliss.identity.domain.progress.PuzzleId
import com.bliss.identity.domain.progress.PuzzleProgress
import com.bliss.identity.domain.user.UserId
import com.bliss.identity.infrastructure.persistence.InMemoryPuzzleProgressRepository
import com.bliss.identity.infrastructure.testdoubles.FixedClock
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class ListProgressChangesUseCaseTest {
    private val now: Instant = Instant.parse("2026-06-28T12:00:00Z")
    private val alice = UserId(UUID.randomUUID())
    private val repo = InMemoryPuzzleProgressRepository()
    private val clock = FixedClock(now)
    private val changes = ListProgressChangesUseCase(repo, clock)

    private suspend fun write(
        at: Instant,
        user: UserId = alice,
    ): PuzzleId {
        val puzzle = PuzzleId(UUID.randomUUID())
        repo.upsert(PuzzleProgress(user, puzzle, "{}", at), expectedUpdatedAt = null)
        return puzzle
    }

    private suspend fun list(
        after: ProgressPosition? = null,
        limit: Int = 200,
    ) = changes.execute(ListProgressChangesQuery(alice, after, limit))

    @Test
    fun `pages through the caller's changes, oldest first`() =
        runTest {
            val third = write(now.minusSeconds(100))
            val first = write(now.minusSeconds(300))
            val second = write(now.minusSeconds(200))
            write(now.minusSeconds(250), user = UserId(UUID.randomUUID()))

            val page = list(limit = 2)
            assertThat(page.items.map { it.puzzleId }).containsExactly(first, second)
            assertThat(page.hasMore).isTrue()
            val rest = list(page.next, limit = 2)
            assertThat(rest.items.map { it.puzzleId }).containsExactly(third)
            assertThat(rest.hasMore).isFalse()
        }

    @Test
    fun `writes stamped at the same instant are all returned across pages`() =
        runTest {
            val written = List(5) { write(now.minusSeconds(100)) }
            val seen = mutableListOf<PuzzleId>()
            var after: ProgressPosition? = null
            do {
                val page = list(after, limit = 2)
                seen += page.items.map { it.puzzleId }
                after = page.next
            } while (page.hasMore)
            assertThat(seen.sortedBy { "$it" }).isEqualTo(written.sortedBy { "$it" })
        }

    @Test
    fun `nothing is sent twice once writes have settled`() =
        runTest {
            write(now.minusSeconds(100))
            val next = list().next
            assertThat(list(next).items).isEmpty()
            assertThat(list(next).next).isEqualTo(next)
        }

    @Test
    fun `a write committed after a later-stamped one is not missed`() =
        runTest {
            write(now)
            val next = list().next
            val late = write(now.minusSeconds(2))
            assertThat(late in list(next).items.map { it.puzzleId }).isTrue()

            clock.set(now.plusSeconds(60))
            assertThat(list(list(next).next).items).isEmpty()
        }

    @Test
    fun `settle cap still applies when the page has more data`() =
        runTest {
            write(now.minusSeconds(4))
            write(now.minusSeconds(3))

            val next = list(limit = 1).next
            val late = write(now.minusSeconds(4).minusMillis(500))
            assertThat(late in list(next, limit = 10).items.map { it.puzzleId }).isTrue()
        }
}
