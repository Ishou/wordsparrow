package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.PuzzleReportReason
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.application.puzzle.ReportedPuzzle
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

class InMemoryPuzzleReportRepository(
    private val authoredPuzzles: InMemoryAuthoredPuzzleRepository,
) : PuzzleReportRepository {
    private class Open(
        val lastReportedAt: Instant,
        val counts: Map<PuzzleReportReason, Int>,
    )

    private val open = ConcurrentHashMap<UUID, Open>()

    init {
        authoredPuzzles.onTextGone(::dismiss)
    }

    override fun report(
        puzzleId: UUID,
        reason: PuzzleReportReason,
        now: Instant,
    ): Boolean {
        var reported = false
        open.compute(puzzleId) { _, before ->
            if (live(puzzleId) == null) {
                before
            } else {
                reported = true
                val counts = before?.counts.orEmpty()
                Open(maxOf(now, before?.lastReportedAt ?: now), counts + (reason to counts.getOrDefault(reason, 0) + 1))
            }
        }
        return reported
    }

    override fun listOpen(
        limit: Int,
        after: PagePosition?,
    ): List<ReportedPuzzle> =
        open
            .mapNotNull { (id, reports) ->
                live(id)?.let { ReportedPuzzle(id, it.authorName, it.createdAt, reports.lastReportedAt, reports.counts, it.name) }
            }.sortedByDescending { PagePosition(it.lastReportedAt, it.puzzleId) }
            .filter { after == null || PagePosition(it.lastReportedAt, it.puzzleId) < after }
            .take(limit)

    override fun dismiss(puzzleId: UUID) {
        open.remove(puzzleId)
    }

    private fun live(puzzleId: UUID): AuthoredPuzzle? = (authoredPuzzles.find(puzzleId) as? AuthoredPuzzleState.Live)?.puzzle
}
