package com.bliss.identity.application.usecases

import com.bliss.identity.application.ports.Clock
import com.bliss.identity.application.ports.ProgressRepository
import com.bliss.identity.application.ports.ProgressUsage
import com.bliss.identity.application.ports.UpsertOutcome
import com.bliss.identity.domain.progress.PuzzleId
import com.bliss.identity.domain.progress.PuzzleProgress
import com.bliss.identity.domain.user.UserId
import java.time.Instant
import java.time.temporal.ChronoUnit

const val MAX_PAYLOAD_BYTES: Int = 64 * 1024
const val MAX_PUZZLES_PER_USER: Int = 10_000
const val MAX_PROGRESS_BYTES_PER_USER: Long = 32L * 1024 * 1024

data class PutProgressCommand(
    val userId: UserId,
    val puzzleId: PuzzleId,
    val payload: String,
    val baseUpdatedAt: Instant?,
)

sealed class PutProgressError(
    message: String,
) : RuntimeException(message) {
    class PayloadTooLarge(
        val sizeBytes: Int,
    ) : PutProgressError("Payload is $sizeBytes bytes; the cap is $MAX_PAYLOAD_BYTES (ADR-0075).")

    class StaleBase(
        val current: PuzzleProgress?,
    ) : PutProgressError("baseUpdatedAt does not match the stored row; re-merge with it.")

    class QuotaExceeded(
        val usage: ProgressUsage,
    ) : PutProgressError("The account's stored progress is full: ${usage.puzzles} other puzzles, ${usage.bytes} bytes (ADR-0126).")
}

class PutProgressUseCase(
    private val progress: ProgressRepository,
    private val clock: Clock,
) {
    suspend fun execute(command: PutProgressCommand): Instant {
        val size = command.payload.toByteArray(Charsets.UTF_8).size
        if (size > MAX_PAYLOAD_BYTES) throw PutProgressError.PayloadTooLarge(size)

        val others = progress.usageExcluding(command.userId, command.puzzleId)
        if (others.puzzles >= MAX_PUZZLES_PER_USER || others.bytes + size > MAX_PROGRESS_BYTES_PER_USER) {
            throw PutProgressError.QuotaExceeded(others)
        }

        // Always later than the row it replaces, or a clock step back would hide the change from other devices.
        val now = maxOf(clock.now(), command.baseUpdatedAt?.plus(1, ChronoUnit.MICROS) ?: Instant.MIN)
        val outcome =
            progress.upsert(
                PuzzleProgress(command.userId, command.puzzleId, command.payload, now),
                expectedUpdatedAt = command.baseUpdatedAt,
            )
        return when (outcome) {
            is UpsertOutcome.Written -> outcome.updatedAt
            is UpsertOutcome.Conflict -> throw PutProgressError.StaleBase(progress.find(command.userId, command.puzzleId))
        }
    }
}
