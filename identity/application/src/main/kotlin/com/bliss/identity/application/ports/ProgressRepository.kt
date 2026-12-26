package com.bliss.identity.application.ports

import com.bliss.identity.domain.progress.PuzzleId
import com.bliss.identity.domain.progress.PuzzleProgress
import com.bliss.identity.domain.user.UserId
import java.time.Instant
import java.util.UUID

// Outcome of a conditional upsert: the adapter enforces optimistic concurrency atomically in SQL (ADR-0075).
sealed interface UpsertOutcome {
    data class Written(
        val updatedAt: Instant,
    ) : UpsertOutcome

    data object Conflict : UpsertOutcome
}

// Place in a user's change list, ordered by write time then puzzle (ADR-0126).
data class ProgressPosition(
    val updatedAt: Instant,
    val puzzleId: PuzzleId,
) {
    companion object {
        val START = ProgressPosition(Instant.EPOCH, PuzzleId(UUID(0, 0)))
    }
}

data class ProgressUsage(
    val puzzles: Int,
    val bytes: Long,
)

interface ProgressRepository {
    suspend fun findByUser(userId: UserId): List<PuzzleProgress>

    suspend fun find(
        userId: UserId,
        puzzleId: PuzzleId,
    ): PuzzleProgress?

    // Null expectedUpdatedAt allows first write; a mismatch with the stored updated_at yields Conflict.
    suspend fun upsert(
        progress: PuzzleProgress,
        expectedUpdatedAt: Instant?,
    ): UpsertOutcome

    // Oldest change first, strictly after the position.
    suspend fun findChangedAfter(
        userId: UserId,
        after: ProgressPosition,
        limit: Int,
    ): List<PuzzleProgress>

    // What the user stores besides this puzzle, so a write can be checked whether or not its row exists.
    suspend fun usageExcluding(
        userId: UserId,
        puzzleId: PuzzleId,
    ): ProgressUsage
}
