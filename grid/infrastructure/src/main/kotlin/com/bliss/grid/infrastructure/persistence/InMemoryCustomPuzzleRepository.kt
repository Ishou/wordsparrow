package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.CustomPuzzle
import com.bliss.grid.application.puzzle.CustomPuzzleRepository
import com.bliss.grid.application.puzzle.CustomPuzzleSummary
import com.bliss.grid.application.puzzle.StoredPuzzle
import java.sql.Connection
import java.util.UUID
import java.util.concurrent.ConcurrentHashMap

/** In-memory [CustomPuzzleRepository] for local dev and route tests; grids live in [puzzles]. */
class InMemoryCustomPuzzleRepository(
    private val puzzles: InMemoryPuzzleRepository,
) : CustomPuzzleRepository {
    private val byId = ConcurrentHashMap<UUID, CustomPuzzle>()

    override fun create(
        conn: Connection,
        custom: CustomPuzzle,
        stored: StoredPuzzle,
    ) {
        puzzles.getOrCompute(custom.puzzleId) { stored }
        byId[custom.puzzleId] = custom
    }

    override fun find(puzzleId: UUID): CustomPuzzle? = byId[puzzleId]

    override fun listByOwner(
        ownerId: UUID,
        limit: Int,
    ): List<CustomPuzzleSummary> =
        byId.values
            .filter { it.ownerId == ownerId }
            .mapNotNull { custom ->
                puzzles.get(custom.puzzleId)?.let {
                    CustomPuzzleSummary(
                        puzzleId = custom.puzzleId,
                        width = it.grid.width,
                        height = it.grid.height,
                        confirmWords = custom.confirmWords,
                        totalLetterCells = it.totalLetterCells,
                        createdAt = it.createdAt,
                    )
                }
            }.sortedByDescending { it.createdAt }
            .take(limit)

    override fun deleteByOwner(ownerId: UUID): Int {
        val owned = byId.values.filter { it.ownerId == ownerId }
        owned.forEach {
            byId.remove(it.puzzleId)
            puzzles.remove(it.puzzleId)
        }
        return owned.size
    }
}
