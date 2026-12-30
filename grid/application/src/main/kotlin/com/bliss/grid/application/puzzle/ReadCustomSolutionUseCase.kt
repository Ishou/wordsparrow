package com.bliss.grid.application.puzzle

import java.util.UUID

/** A custom grid, letters included, for its owner alone (ADR-0128, amendment 2026-12-30). */
class ReadCustomSolutionUseCase(
    private val customPuzzles: CustomPuzzleRepository,
    private val puzzles: PuzzleReader,
) {
    fun execute(
        puzzleId: UUID,
        callerId: UUID,
    ): StoredPuzzle? {
        // One answer for every refusal, given before the letters are read.
        if (customPuzzles.find(puzzleId)?.ownerId != callerId) return null
        return puzzles.get(puzzleId)
    }
}
