package com.bliss.grid.application.puzzle

import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

/** The small daily of a date, from the start of its UTC day (ADR-0139). */
class ReadSmallDailyUseCase(
    private val smallDailies: PuzzleRepository,
    private val clock: Clock,
) {
    init {
        require(smallDailies.dailySize == DailySize.SMALL) { "the large daily is never served as the small one" }
    }

    /** Today's when [date] is null. */
    fun execute(date: LocalDate?): StoredDailyPuzzle? {
        val today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
        val day = date ?: today
        // Before any read, so that a refusal says nothing about the grids to come.
        if (day.isAfter(today) || day.isBefore(ListDailyPuzzlesUseCase.DEFAULT_LAUNCH_ANCHOR)) return null
        return smallDailies.getCurrentForDate(day)
    }
}
