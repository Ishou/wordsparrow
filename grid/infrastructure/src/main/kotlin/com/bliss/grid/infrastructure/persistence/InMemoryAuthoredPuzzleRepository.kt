package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.AuthoredPuzzleSummary
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.RemovedPuzzle
import com.bliss.grid.application.puzzle.RemovedPuzzleSummary
import com.bliss.grid.domain.authoring.AuthoredGridName
import java.sql.Connection
import java.time.Instant
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList

/** In-memory [AuthoredPuzzleRepository] for local dev and route tests. */
class InMemoryAuthoredPuzzleRepository : AuthoredPuzzleRepository {
    private data class Row(
        val ownerId: UUID,
        val createdAt: Instant,
        val puzzle: AuthoredPuzzle?,
        val removed: RemovedPuzzle? = null,
    )

    private val rows = ConcurrentHashMap<UUID, Row>()
    private val textGone = CopyOnWriteArrayList<(UUID) -> Unit>()

    /** Runs [listener] once a grid is erased or removed, as its reports go with its text. */
    fun onTextGone(listener: (UUID) -> Unit) {
        textGone += listener
    }

    override fun create(
        conn: Connection,
        puzzle: AuthoredPuzzle,
    ) {
        rows[puzzle.puzzleId] = Row(puzzle.ownerId, puzzle.createdAt, puzzle)
    }

    override fun find(puzzleId: UUID): AuthoredPuzzleState? {
        val row = rows[puzzleId] ?: return null
        return row.puzzle?.let { AuthoredPuzzleState.Live(it) } ?: AuthoredPuzzleState.Erased
    }

    override fun listByOwner(
        ownerId: UUID,
        limit: Int,
        after: PagePosition?,
    ): List<AuthoredPuzzleSummary> =
        rows.values
            .filter { it.ownerId == ownerId }
            .mapNotNull { it.puzzle }
            .sortedByDescending { PagePosition(it.createdAt, it.puzzleId) }
            .filter { after == null || PagePosition(it.createdAt, it.puzzleId) < after }
            .take(limit)
            .map {
                AuthoredPuzzleSummary(
                    puzzleId = it.puzzleId,
                    width = it.grid.width,
                    height = it.grid.height,
                    totalLetterCells = it.stored.totalLetterCells,
                    entries = it.entries,
                    createdAt = it.createdAt,
                    name = it.name,
                )
            }

    override fun countCreatedSince(
        conn: Connection,
        ownerId: UUID,
        since: Instant,
    ): Int = rows.values.count { it.ownerId == ownerId && it.createdAt >= since }

    override fun rename(
        puzzleId: UUID,
        ownerId: UUID,
        name: AuthoredGridName?,
    ): Boolean {
        val row =
            rows.computeIfPresent(puzzleId) { _, row ->
                row.takeIf { it.ownerId != ownerId } ?: row.copy(puzzle = row.puzzle?.copy(name = name?.value))
            }
        return row?.ownerId == ownerId && row.puzzle != null
    }

    override fun erase(
        puzzleId: UUID,
        now: Instant,
        ownerId: UUID,
    ): Boolean = eraseIf(puzzleId) { it.ownerId == ownerId }

    override fun eraseAny(
        puzzleId: UUID,
        now: Instant,
    ): Boolean = eraseIf(puzzleId) { true }

    override fun remove(
        puzzleId: UUID,
        now: Instant,
    ): Boolean {
        val after =
            rows.computeIfPresent(puzzleId) { _, row ->
                row.puzzle?.let { row.copy(puzzle = null, removed = RemovedPuzzle(it, now)) } ?: row
            }
        textGone.forEach { it(puzzleId) }
        return after?.removed?.takeIf { now < it.keptUntil } != null
    }

    override fun restore(
        puzzleId: UUID,
        now: Instant,
    ): Boolean {
        val after =
            rows.computeIfPresent(puzzleId) { _, row ->
                row.removed?.takeIf { now < it.keptUntil }?.let { row.copy(puzzle = it.puzzle, removed = null) } ?: row
            }
        return after?.puzzle != null
    }

    override fun findRemoved(
        puzzleId: UUID,
        now: Instant,
    ): RemovedPuzzle? = rows[puzzleId]?.removed?.takeIf { now < it.keptUntil }

    override fun listRemoved(
        now: Instant,
        limit: Int,
        after: PagePosition?,
    ): List<RemovedPuzzleSummary> =
        rows.values
            .mapNotNull { it.removed }
            .filter { now < it.keptUntil }
            .map { RemovedPuzzleSummary(it.puzzle.puzzleId, it.puzzle.authorName, it.puzzle.createdAt, it.removedAt, it.puzzle.name) }
            .sortedByDescending { PagePosition(it.removedAt, it.puzzleId) }
            .filter { after == null || PagePosition(it.removedAt, it.puzzleId) < after }
            .take(limit)

    // The time of erasure is not kept here: nothing reads it back.
    private fun eraseIf(
        puzzleId: UUID,
        allowed: (Row) -> Boolean,
    ): Boolean {
        var erased = false
        rows.computeIfPresent(puzzleId) { _, row ->
            erased = (row.puzzle != null || row.removed != null) && allowed(row)
            if (erased) row.copy(puzzle = null, removed = null) else row
        }
        if (erased) textGone.forEach { it(puzzleId) }
        return erased
    }

    override fun deleteByOwner(ownerId: UUID): Int {
        val owned = rows.filterValues { it.ownerId == ownerId }.keys
        owned.forEach { rows.remove(it) }
        return owned.size
    }
}
