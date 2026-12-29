package com.bliss.grid.application.puzzle

import java.util.UUID

/** Reads a stored grid by its id, whatever its kind. */
fun interface PuzzleReader {
    fun get(puzzleId: UUID): StoredPuzzle?
}

/** The only place that knows a grid may sit in either store (ADR-0132 §5). */
class FindPuzzleUseCase(
    private val puzzles: PuzzleReader,
    private val authored: AuthoredPuzzleRepository? = null,
) : PuzzleReader {
    fun find(puzzleId: UUID): FoundPuzzle? =
        puzzles.get(puzzleId)?.let { FoundPuzzle.Live(it) }
            ?: when (val state = authored?.find(puzzleId)) {
                is AuthoredPuzzleState.Live -> FoundPuzzle.Live(state.puzzle.stored, state.puzzle.authorName)
                AuthoredPuzzleState.Erased -> FoundPuzzle.Erased
                null -> null
            }

    override fun get(puzzleId: UUID): StoredPuzzle? = (find(puzzleId) as? FoundPuzzle.Live)?.stored
}

sealed interface FoundPuzzle {
    /** [authorName] is set only on a grid made from a player's own words. */
    data class Live(
        val stored: StoredPuzzle,
        val authorName: String? = null,
    ) : FoundPuzzle

    data object Erased : FoundPuzzle
}
