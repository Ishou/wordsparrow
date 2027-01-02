package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.PuzzleReportReason
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.application.puzzle.ReportedPuzzle
import com.bliss.grid.domain.authoring.AuthoredGridName
import com.bliss.grid.domain.model.Grid
import org.junit.jupiter.api.Test
import java.sql.Connection
import java.time.Instant
import java.util.UUID

/** What both adapters owe the report and moderation routes (ADR-0132 §4). */
abstract class PuzzleReportRepositoryContract {
    protected abstract val authored: AuthoredPuzzleRepository
    protected abstract val reports: PuzzleReportRepository

    protected abstract fun <T> onConnection(block: (Connection) -> T): T

    private val owner = UUID.randomUUID()

    private fun create(): UUID {
        val grid = Grid.fromPlacements(3, 3, emptyList())
        val puzzle = AuthoredPuzzle(UUID.randomUUID(), owner, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, DAY)
        onConnection { authored.create(it, puzzle) }
        return puzzle.puzzleId
    }

    private fun report(
        id: UUID,
        reason: PuzzleReportReason = PuzzleReportReason.INSULT,
        at: Instant = DAY,
    ) = reports.report(id, reason, at)

    @Test
    fun `reports of a grid add up by reason and keep the latest date`() {
        val id = create()
        report(id)
        report(id, at = DAY.plusSeconds(60))
        report(id, PuzzleReportReason.OTHER, DAY.plusSeconds(30))

        val counts = mapOf(PuzzleReportReason.INSULT to 2, PuzzleReportReason.OTHER to 1)
        assertThat(reports.listOpen(10)).isEqualTo(listOf(ReportedPuzzle(id, "Camille", DAY, DAY.plusSeconds(60), counts)))
    }

    @Test
    fun `a reported grid carries the name its author gave it`() {
        val id = create().also { report(it) }
        authored.rename(id, owner, (AuthoredGridName.parse("Pour Léa") as AuthoredGridName.Parsed.Accepted).name)

        assertThat(reports.listOpen(10).single().name).isEqualTo("Pour Léa")
    }

    @Test
    fun `a report on an unknown, erased or removed grid leaves nothing`() {
        val erased = create().also { authored.eraseAny(it, DAY) }
        val removed = create().also { authored.remove(it, DAY) }

        assertThat(report(UUID.randomUUID())).isFalse()
        assertThat(report(erased)).isFalse()
        assertThat(report(removed)).isFalse()
        assertThat(reports.listOpen(10)).isEmpty()
    }

    @Test
    fun `an erased grid, or that of a deleted account, leaves the list`() {
        report(create().also { report(it) })
        authored.erase(reports.listOpen(1).single().puzzleId, DAY, owner)
        assertThat(reports.listOpen(10)).isEmpty()

        report(create())
        authored.deleteByOwner(owner)
        assertThat(reports.listOpen(10)).isEmpty()
    }

    @Test
    fun `a restored grid starts without reports, and can be reported again`() {
        val id = create().also { report(it) }
        authored.remove(id, DAY)
        authored.restore(id, DAY)
        assertThat(reports.listOpen(10)).isEmpty()

        assertThat(report(id)).isTrue()
        assertThat(reports.listOpen(10).single().puzzleId).isEqualTo(id)
    }

    @Test
    fun `dismissed reports are gone, and a later one opens the grid again`() {
        val id = create()
        report(id)
        reports.dismiss(id)
        assertThat(reports.listOpen(10)).isEmpty()

        assertThat(report(id, PuzzleReportReason.PRIVATE_PERSON)).isTrue()
        assertThat(reports.listOpen(10).single().counts).isEqualTo(mapOf(PuzzleReportReason.PRIVATE_PERSON to 1))
    }

    @Test
    fun `pages neither skip nor repeat a grid, even among reports of the same instant`() {
        val sameInstant = List(7) { create().also(::report) }
        val latest = create().also { report(it, at = DAY.plusSeconds(1)) }

        val seen = mutableListOf<UUID>()
        var after: PagePosition? = null
        do {
            val page = reports.listOpen(limit = 2, after = after)
            seen += page.map { it.puzzleId }
            after = page.lastOrNull()?.let { PagePosition(it.lastReportedAt, it.puzzleId) }
        } while (page.isNotEmpty())

        assertThat(seen).isEqualTo(listOf(latest) + sameInstant.sortedByDescending { it.toString() })
    }

    private companion object {
        val DAY: Instant = Instant.parse("2026-12-29T10:00:00Z")
    }
}
