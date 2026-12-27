package com.bliss.grid.application.puzzle

import java.sql.Connection
import java.time.Instant
import java.util.UUID

/** Ownership and rules of a subscriber's custom grid (ADR-0128); the grid itself is an ordinary stored puzzle. */
interface CustomPuzzleRepository {
    /** Stores the grid and its settings on the caller's transaction, so neither exists without the other. */
    fun create(
        conn: Connection,
        custom: CustomPuzzle,
        stored: StoredPuzzle,
    )

    /** `null` for a daily, a multiplayer grid or an unknown id. */
    fun find(puzzleId: UUID): CustomPuzzle?

    fun listByOwner(
        ownerId: UUID,
        limit: Int,
    ): List<CustomPuzzleSummary>

    /** Account deletion (ADR-0128 §4): removes the grids themselves; returns how many. */
    fun deleteByOwner(ownerId: UUID): Int
}

data class CustomPuzzle(
    val puzzleId: UUID,
    val ownerId: UUID,
    val confirmWords: Boolean,
)

data class CustomPuzzleSummary(
    val puzzleId: UUID,
    val width: Int,
    val height: Int,
    val confirmWords: Boolean,
    val totalLetterCells: Int,
    val createdAt: Instant,
)
