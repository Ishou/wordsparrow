package com.bliss.survey.application.ports

import com.bliss.survey.domain.model.PlayerReport
import com.bliss.survey.domain.model.ReportId
import com.bliss.survey.domain.model.ReportStatus
import com.bliss.survey.domain.model.UserId
import java.time.Instant
import java.util.UUID

interface SignalementRepository {
    /** Returns false when the partial unique index rejects a duplicate authenticated report; true when the row was stored. */
    suspend fun insert(report: PlayerReport): Boolean

    /** The id of this reporter's existing report for the same clue+puzzle, or null — drives idempotent dedup (returns the real persisted id). */
    suspend fun findExisting(
        reporterId: UserId,
        clueText: String,
        puzzleId: UUID?,
    ): ReportId?

    suspend fun listPending(): List<PlayerReport>

    /** Already-triaged reports (dismissed or actioned), newest triagedAt first, capped at [limit]. */
    suspend fun listHandled(limit: Int): List<PlayerReport>

    suspend fun findById(id: ReportId): PlayerReport?

    /** Settles the group [id] stands for in the queue, up to [id] itself, and erases its notes, in one write (ADR-0116). */
    suspend fun updateStatus(
        id: ReportId,
        status: ReportStatus,
        triagedBy: UserId,
        triagedAt: Instant,
    )

    /** Reopens every report settled by the same decision as [id], with triagedAt/triagedBy cleared (ADR-0116). */
    suspend fun revertToPending(id: ReportId)

    suspend fun anonymiseForUser(userId: UserId)

    /** Erases the notes that handled reports still carry; returns how many. */
    suspend fun eraseHandledNotes(): Int

    /** Deletes the reports handled at [cutoff] or before; returns how many. */
    suspend fun deleteHandledUntil(cutoff: Instant): Int
}
