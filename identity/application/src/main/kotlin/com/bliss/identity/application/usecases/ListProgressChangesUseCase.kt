package com.bliss.identity.application.usecases

import com.bliss.identity.application.ports.Clock
import com.bliss.identity.application.ports.ProgressPosition
import com.bliss.identity.application.ports.ProgressRepository
import com.bliss.identity.domain.progress.PuzzleProgress
import com.bliss.identity.domain.user.UserId
import java.time.Duration

const val MAX_PROGRESS_PAGE: Int = 200

// A write is stamped before it is committed, so one stamped this recently may still be on its way (ADR-0126).
val PROGRESS_SETTLE_TIME: Duration = Duration.ofSeconds(5)

data class ListProgressChangesQuery(
    val userId: UserId,
    val after: ProgressPosition?,
    val limit: Int = MAX_PROGRESS_PAGE,
)

data class ProgressChanges(
    val items: List<PuzzleProgress>,
    val next: ProgressPosition,
    val hasMore: Boolean,
)

class ListProgressChangesUseCase(
    private val progress: ProgressRepository,
    private val clock: Clock,
) {
    suspend fun execute(query: ListProgressChangesQuery): ProgressChanges {
        val limit = query.limit.coerceIn(1, MAX_PROGRESS_PAGE)
        val after = query.after ?: ProgressPosition.START
        val settled = clock.now().minus(PROGRESS_SETTLE_TIME)
        val found = progress.findChangedAfter(query.userId, after, limit + 1)
        val items = found.take(limit)
        val last = items.lastOrNull()?.let { ProgressPosition(it.updatedAt, it.puzzleId) } ?: after
        val hasMore = found.size > limit
        val next = if (hasMore || last.updatedAt <= settled) last else ProgressPosition(settled, ProgressPosition.START.puzzleId)
        return ProgressChanges(items, next, hasMore)
    }
}
