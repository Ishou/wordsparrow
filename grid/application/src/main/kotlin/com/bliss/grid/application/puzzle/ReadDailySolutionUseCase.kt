package com.bliss.grid.application.puzzle

import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

/** The daily of a date, letters included, once its UTC day is over (ADR-0135). */
class ReadDailySolutionUseCase(
    private val puzzles: PuzzleRepository,
    private val clock: Clock,
) {
    fun execute(date: LocalDate): StoredDailyPuzzle? {
        val today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
        // Before any read, so that a refusal says nothing about the grids to come.
        if (!date.isBefore(today) || date.isBefore(ListDailyPuzzlesUseCase.DEFAULT_LAUNCH_ANCHOR)) return null
        return puzzles.getCurrentForDate(date)
    }
}
