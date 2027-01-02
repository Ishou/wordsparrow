package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.PuzzleRepository

/** The large dailies, and the only way to the small ones of the same store (ADR-0139). */
interface DailyPuzzleStore : PuzzleRepository {
    fun smallDailies(): PuzzleRepository
}
