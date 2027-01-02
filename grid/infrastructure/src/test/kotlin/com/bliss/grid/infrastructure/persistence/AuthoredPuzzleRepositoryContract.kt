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
import com.bliss.grid.application.puzzle.PagePosition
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
    fun `only the owner erases, and the maintainer removes any`() {
        val puzzle = create()

        assertThat(repository.erase(puzzle.puzzleId, DAY, UUID.randomUUID())).isFalse()
        assertUntouched(puzzle)
        assertThat(repository.remove(puzzle.puzzleId, DAY)).isTrue()
    }

    @Test
    fun `the count starts at the given instant`() {
        create(createdAt = DAY.minusSeconds(1))
        create(createdAt = DAY)

        assertThat(onConnection { repository.countCreatedSince(it, owner, DAY) }).isEqualTo(1)
    }

    @Test
    fun `account deletion leaves nothing, erased grids included`() {
        val live = create().puzzleId
        val erased = create().puzzleId.also { repository.erase(it, DAY, owner) }
        val other = create(ownerId = UUID.randomUUID())

        assertThat(repository.deleteByOwner(owner)).isEqualTo(2)

        assertThat(repository.find(live)).isNull()
        assertThat(repository.find(erased)).isNull()
        assertUntouched(other)
    }

    protected companion object {
        val DAY: Instant = Instant.parse("2026-12-29T15:30:00Z")
    }
}
