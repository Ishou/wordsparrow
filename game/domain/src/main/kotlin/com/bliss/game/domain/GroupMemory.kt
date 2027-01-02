package com.bliss.game.domain

import java.time.LocalDate

/** What a group remembers of itself, and never of one member (ADR-0140, amendment 2027-01-02). */
data class GroupMemory(
    val minisFinished: Int = 0,
    val lastDay: LocalDate? = null,
    /** Days in a row with a finish, up to [lastDay]. */
    val run: Int = 0,
    /** The run that stopped two days before [lastDay], while the day between is missing. */
    val runBeforeGap: Int = 0,
) {
    /** One more finish, for a day that is still open: [lastDay], the day before it, or a later one. */
    fun finishedOn(day: LocalDate): GroupMemory {
        val counted = copy(minisFinished = minisFinished + 1)
        return when {
            lastDay == null || day > lastDay.plusDays(2) -> counted.copy(lastDay = day, run = 1, runBeforeGap = 0)
            day == lastDay.plusDays(2) -> counted.copy(lastDay = day, run = 1, runBeforeGap = run)
            day == lastDay.plusDays(1) -> counted.copy(lastDay = day, run = run + 1, runBeforeGap = 0)
            day == lastDay.minusDays(1) && run == 1 -> counted.copy(run = runBeforeGap + 2, runBeforeGap = 0)
            else -> counted
        }
    }

    /** Out once neither [today] nor the day before has a finish. */
    fun daysInARow(today: LocalDate): Int = if (lastDay != null && lastDay >= today.minusDays(1)) run else 0
}
