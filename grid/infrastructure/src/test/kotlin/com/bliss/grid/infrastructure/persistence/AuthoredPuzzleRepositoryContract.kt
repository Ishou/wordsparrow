package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.KEPT_AFTER_REMOVAL
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.RemovedPuzzle
import com.bliss.grid.application.puzzle.RemovedPuzzleSummary
import com.bliss.grid.domain.authoring.AuthoredGridName
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Duration
import java.time.Instant
import java.util.UUID

/** What both adapters owe the use cases (ADR-0132). */
abstract class AuthoredPuzzleRepositoryContract {
    protected abstract val repository: AuthoredPuzzleRepository

    protected abstract fun <T> onConnection(block: (Connection) -> T): T

    private val owner = UUID.randomUUID()

    private fun name(text: String): AuthoredGridName? = (AuthoredGridName.parse(text) as AuthoredGridName.Parsed.Accepted).name

    protected fun create(
        ownerId: UUID = owner,
        createdAt: Instant = DAY,
    ): AuthoredPuzzle {
        val word = WordPlacement(Word(text = "OR", definition = "métal"), Position(Row(0), Column(0)), Direction.RIGHT)
        val grid = Grid.fromPlacements(width = 3, height = 3, placements = listOf(word))
        val puzzle = AuthoredPuzzle(UUID.randomUUID(), ownerId, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, createdAt)
        onConnection { repository.create(it, puzzle) }
        return puzzle
    }

    protected fun createNamed(): AuthoredPuzzle {
        val puzzle = create()
        repository.rename(puzzle.puzzleId, owner, name("Léa"))
        return puzzle.copy(name = "Léa")
    }

    protected fun assertUntouched(puzzle: AuthoredPuzzle) {
        val found = (repository.find(puzzle.puzzleId) as AuthoredPuzzleState.Live).puzzle
        assertThat(found.grid.placements).isEqualTo(puzzle.grid.placements)
        // Grid compares by identity.
        assertThat(found.copy(grid = puzzle.grid)).isEqualTo(puzzle)
    }

    @Test
    fun `a stored grid reads back as it was`() {
        val puzzle = create()

        assertUntouched(puzzle)
        assertThat(repository.find(UUID.randomUUID())).isNull()
    }

    @Test
    fun `a stored grid still tells which words are its author's`() {
        val found = (repository.find(create().puzzleId) as AuthoredPuzzleState.Live).puzzle

        assertThat(found.authorPlacements.map { it.word.text }).isEqualTo(listOf("OR"))
    }

    @Test
    fun `the list holds the owner's grids, newest first, up to the limit`() {
        create()
        val second = create(createdAt = DAY.plusSeconds(60))
        val third = create(createdAt = DAY.plusSeconds(120))
        create(ownerId = UUID.randomUUID(), createdAt = DAY.plusSeconds(180))

        val listed = repository.listByOwner(owner, limit = 2)

        assertThat(listed.map { it.puzzleId }).isEqualTo(listOf(third.puzzleId, second.puzzleId))
        assertThat(listed.first().entries).isEqualTo(listOf(AuthoredEntry("Or", "métal")))
        assertThat(listed.first().totalLetterCells).isEqualTo(2)
    }

    @Test
    fun `pages neither skip nor repeat a grid, even among grids of the same instant`() {
        val sameInstant = List(9) { create().puzzleId }
        val newest = create(createdAt = DAY.plusSeconds(1)).puzzleId
        val oldest = create(createdAt = DAY.minusSeconds(1)).puzzleId
        val erased = create().puzzleId.also { repository.erase(it, DAY, owner) }

        val seen = mutableListOf<UUID>()
        var after: PagePosition? = null
        do {
            val page = repository.listByOwner(owner, limit = 2, after = after)
            seen += page.map { it.puzzleId }
            after = page.lastOrNull()?.let { PagePosition(it.createdAt, it.puzzleId) }
        } while (page.isNotEmpty())

        // Both adapters settle ties by the bytes of the id.
        assertThat(seen).isEqualTo(listOf(newest) + sameInstant.sortedByDescending { it.toString() } + oldest)
        assertThat(erased in seen).isFalse()
    }

    @Test
    fun `an erased grid keeps only its id, and still counts in the quota`() {
        val id = create().puzzleId

        assertThat(repository.erase(id, DAY, owner)).isTrue()

        assertThat(repository.find(id)).isEqualTo(AuthoredPuzzleState.Erased)
        assertThat(repository.listByOwner(owner, limit = 10)).isEmpty()
        assertThat(onConnection { repository.countCreatedSince(it, owner, DAY) }).isEqualTo(1)
        assertThat(repository.erase(id, DAY, owner)).isFalse()
    }

    @Test
    fun `a grid is named, renamed and unnamed without anything else changing`() {
        val puzzle = create()
        assertThat(repository.listByOwner(owner, limit = 1).single().name).isNull()

        for (name in listOf(name("Les 60 ans de Maman"), name("Pour ❤️ Léa"), null)) {
            assertThat(repository.rename(puzzle.puzzleId, owner, name)).isTrue()
            assertUntouched(puzzle.copy(name = name?.value))
            assertThat(repository.listByOwner(owner, limit = 1).single().name).isEqualTo(name?.value)
        }
    }

    @Test
    fun `only the owner names a grid, and only while it has its text`() {
        val puzzle = create()
        val erased = create().puzzleId
        val removed = create().puzzleId
        for (id in listOf(erased, removed)) assertThat(repository.rename(id, owner, name("Léa"))).isTrue()
        assertThat(repository.erase(erased, DAY, owner)).isTrue()
        assertThat(repository.remove(removed, DAY)).isTrue()

        assertThat(repository.rename(puzzle.puzzleId, UUID.randomUUID(), name("Léa"))).isFalse()
        for (id in listOf(erased, removed, UUID.randomUUID())) assertThat(repository.rename(id, owner, name("Léa"))).isFalse()
        assertUntouched(puzzle)
    }

    @Test
    fun `only the owner erases, and the maintainer erases any`() {
        val puzzle = create()

        assertThat(repository.erase(puzzle.puzzleId, DAY, UUID.randomUUID())).isFalse()
        assertUntouched(puzzle)
        assertThat(repository.eraseAny(puzzle.puzzleId, DAY)).isTrue()
        assertThat(repository.find(puzzle.puzzleId)).isEqualTo(AuthoredPuzzleState.Erased)
        assertThat(repository.eraseAny(puzzle.puzzleId, DAY)).isFalse()
    }

    @Test
    fun `a removed grid looks erased to its players and its author, and the maintainer reads it whole`() {
        val puzzle = createNamed()

        assertThat(repository.remove(puzzle.puzzleId, DAY)).isTrue()

        assertThat(repository.find(puzzle.puzzleId)).isEqualTo(AuthoredPuzzleState.Erased)
        assertThat(repository.listByOwner(owner, limit = 10)).isEmpty()
        assertThat(onConnection { repository.countCreatedSince(it, owner, DAY) }).isEqualTo(1)
        val removed = repository.findRemoved(puzzle.puzzleId, DAY)!!
        assertThat(removed.puzzle.grid.placements).isEqualTo(puzzle.grid.placements)
        assertThat(removed.copy(puzzle = removed.puzzle.copy(grid = puzzle.grid))).isEqualTo(RemovedPuzzle(puzzle, DAY))
        assertThat(removed.keptUntil).isEqualTo(Instant.parse("2027-01-28T15:30:00Z"))
    }

    @Test
    fun `a restored grid is back as it was, and can be removed again for the whole time`() {
        val puzzle = createNamed()
        repository.remove(puzzle.puzzleId, DAY)

        assertThat(repository.restore(puzzle.puzzleId, LAST_MOMENT)).isTrue()

        assertUntouched(puzzle)
        assertThat(repository.findRemoved(puzzle.puzzleId, LAST_MOMENT)).isNull()
        assertThat(repository.restore(puzzle.puzzleId, LAST_MOMENT)).isTrue()
        assertUntouched(puzzle)
        repository.remove(puzzle.puzzleId, LAST_MOMENT)
        assertThat(repository.findRemoved(puzzle.puzzleId, LAST_MOMENT)!!.removedAt).isEqualTo(LAST_MOMENT)
    }

    @Test
    fun `removing twice keeps the first date`() {
        val id = create().puzzleId
        repository.remove(id, DAY)

        assertThat(repository.remove(id, LAST_MOMENT)).isTrue()

        assertThat(repository.findRemoved(id, LAST_MOMENT)!!.removedAt).isEqualTo(DAY)
    }

    @Test
    fun `once its time is over a removed grid counts as erased, though its text can still be erased`() {
        val id = create().puzzleId
        repository.remove(id, DAY)
        val over = DAY + KEPT_AFTER_REMOVAL

        assertThat(repository.findRemoved(id, over)).isNull()
        assertThat(repository.listRemoved(over, limit = 10)).isEmpty()
        assertThat(repository.restore(id, over)).isFalse()
        assertThat(repository.remove(id, over)).isFalse()
        assertThat(repository.find(id)).isEqualTo(AuthoredPuzzleState.Erased)
        assertThat(repository.eraseAny(id, over)).isTrue()
    }

    @Test
    fun `a removed grid is erased for good by its author or the maintainer, and by no one else`() {
        val ids = List(2) { create().puzzleId.also { repository.remove(it, DAY) } }

        assertThat(repository.erase(ids[0], DAY, UUID.randomUUID())).isFalse()
        assertThat(repository.erase(ids[0], DAY, owner)).isTrue()
        assertThat(repository.eraseAny(ids[1], DAY)).isTrue()

        ids.forEach {
            assertThat(repository.findRemoved(it, DAY)).isNull()
            assertThat(repository.restore(it, DAY)).isFalse()
            assertThat(repository.remove(it, DAY)).isFalse()
            assertThat(repository.erase(it, DAY, owner)).isFalse()
        }
    }

    @Test
    fun `an unknown or erased grid can be neither removed nor restored`() {
        val erased = create().puzzleId.also { repository.erase(it, DAY, owner) }

        for (id in listOf(UUID.randomUUID(), erased)) {
            assertThat(repository.remove(id, DAY)).isFalse()
            assertThat(repository.restore(id, DAY)).isFalse()
            assertThat(repository.findRemoved(id, DAY)).isNull()
        }
    }

    @Test
    fun `removed grids are listed page by page, the latest removed first`() {
        create()
        val sameInstant = List(5) { create().puzzleId.also { repository.remove(it, DAY) } }
        val latest = createNamed().puzzleId.also { repository.remove(it, DAY.plusSeconds(1)) }

        val seen = mutableListOf<RemovedPuzzleSummary>()
        do {
            val page =
                repository.listRemoved(
                    LAST_MOMENT,
                    limit = 2,
                    after = seen.lastOrNull()?.let { PagePosition(it.removedAt, it.puzzleId) },
                )
            seen += page
        } while (page.isNotEmpty())

        assertThat(seen.map { it.puzzleId }).isEqualTo(listOf(latest) + sameInstant.sortedByDescending { it.toString() })
        assertThat(seen.first()).isEqualTo(RemovedPuzzleSummary(latest, "Camille", DAY, DAY.plusSeconds(1), "Léa"))
    }

    @Test
    fun `the count starts at the given instant`() {
        create(createdAt = DAY.minusSeconds(1))
        create(createdAt = DAY)

        assertThat(onConnection { repository.countCreatedSince(it, owner, DAY) }).isEqualTo(1)
    }

    @Test
    fun `account deletion leaves nothing, erased and removed grids included`() {
        val live = create().puzzleId
        val erased = create().puzzleId.also { repository.erase(it, DAY, owner) }
        val removed = create().puzzleId.also { repository.remove(it, DAY) }
        val other = create(ownerId = UUID.randomUUID())

        assertThat(repository.deleteByOwner(owner)).isEqualTo(3)

        assertThat(repository.find(live)).isNull()
        assertThat(repository.find(erased)).isNull()
        assertThat(repository.find(removed)).isNull()
        assertThat(repository.findRemoved(removed, DAY)).isNull()
        assertUntouched(other)
    }

    protected companion object {
        val DAY: Instant = Instant.parse("2026-12-29T15:30:00Z")
        val LAST_MOMENT: Instant = DAY + KEPT_AFTER_REMOVAL - Duration.ofSeconds(1)
    }
}
