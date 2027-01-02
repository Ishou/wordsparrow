package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.DailySize

/** The date column of `puzzles` for each daily; a row never has both (ADR-0139). */
internal val DailySize.dateColumn: String
    get() =
        when (this) {
            DailySize.LARGE -> "puzzle_date"
            DailySize.SMALL -> "small_daily_date"
        }
