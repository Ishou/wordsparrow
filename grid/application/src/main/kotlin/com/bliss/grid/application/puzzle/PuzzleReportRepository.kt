package com.bliss.grid.application.puzzle

import java.time.Instant
import java.util.UUID

/** Open reports on player-made grids: counts per reason, nothing about who reported (ADR-0132 §4). */
interface PuzzleReportRepository {
    /** False when no player-made grid with this id still has its text; nothing is kept then. */
    fun report(
        puzzleId: UUID,
        reason: PuzzleReportReason,
        now: Instant,
    ): Boolean

    /** The latest reported first, without the erased grids; [after] is the last row of the page before. */
    fun listOpen(
        limit: Int,
        after: PagePosition? = null,
    ): List<ReportedPuzzle>

    fun dismiss(puzzleId: UUID)
}

enum class PuzzleReportReason { INSULT, PRIVATE_PERSON, SEXUAL_OR_VIOLENT, OTHER }

data class ReportedPuzzle(
    val puzzleId: UUID,
    val authorName: String,
    val createdAt: Instant,
    val lastReportedAt: Instant,
    val counts: Map<PuzzleReportReason, Int>,
    val name: String? = null,
)
