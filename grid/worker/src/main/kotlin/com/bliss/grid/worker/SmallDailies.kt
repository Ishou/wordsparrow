package com.bliss.grid.worker

import com.bliss.grid.application.puzzle.DailyPuzzleSelector
import com.bliss.grid.application.puzzle.DailySize
import com.bliss.grid.application.puzzle.EnsureUpcomingDailiesUseCase
import com.bliss.grid.application.puzzle.GeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.GridGenerationPort
import com.bliss.grid.application.puzzle.asLibraryGridGenerationPort
import com.bliss.grid.application.puzzle.smallDailyConstraints
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.infrastructure.layouts.ResourceLayoutLibrary
import com.bliss.grid.infrastructure.persistence.DailyPuzzleStore
import org.slf4j.LoggerFactory
import java.time.LocalDate

internal const val SMALL_DAILY_TITLE: String = "Petite grille du jour"

/** Three days fewer than the large daily, so that the large grids around each date are already known (ADR-0139). */
internal const val SMALL_DAILY_WINDOW_DAYS: Int =
    EnsureUpcomingDailiesUseCase.DEFAULT_WINDOW_DAYS - EnsureUpcomingDailiesUseCase.DEFAULT_COMPANION_GAP_DAYS

private val log = LoggerFactory.getLogger("com.bliss.grid.worker.SmallDailies")

/** The small daily grids, whose clues stay away from those of the large ones (ADR-0139). */
internal fun smallDailies(
    dailies: DailyPuzzleStore,
    gridGenerationPort: GridGenerationPort,
    windowDays: Int,
): EnsureUpcomingDailiesUseCase {
    val small = dailies.smallDailies()
    require(small.dailySize == DailySize.SMALL) { "a small daily is never written among the large ones" }
    val (minGap, maxGap) = recurrenceGapsFromEnv()
    return EnsureUpcomingDailiesUseCase(
        puzzleRepository = small,
        gridGenerationPort = gridGenerationPort,
        dailyPuzzleSelector = DailyPuzzleSelector(),
        title = SMALL_DAILY_TITLE,
        recurrenceMinGapDays = minGap,
        recurrenceMaxGapDays = maxGap,
        windowDays = windowDays,
        // The port tries ten layouts twice by itself.
        maxAttempts = 1,
        companionDailies = dailies,
    )
}

internal fun smallGridGenerationPort(words: WordRepository): GridGenerationPort =
    GeneratePuzzleUseCase(
        wordRepository = words,
        defaults = smallDailyConstraints(),
        layoutLibrary = ResourceLayoutLibrary(),
    ).asLibraryGridGenerationPort()

internal fun executeSmallDailies(
    dailies: DailyPuzzleStore,
    gridGenerationPort: GridGenerationPort,
    today: LocalDate,
): Int {
    val summary = smallDailies(dailies, gridGenerationPort, SMALL_DAILY_WINDOW_DAYS).execute(today)
    // An event of its own: the freshness alert of the large daily counts the clean lines of its event.
    log.info(
        "event=ensure_small_dailies_summary persisted_count={} generated_count={} failed_count={} skipped_count={} failed_dates=[{}] skipped_dates=[{}]",
        summary.persistedDates.size,
        summary.generatedDates.size,
        summary.failedDates.size,
        summary.skippedDates.size,
        summary.failedDates.joinToString(separator = ","),
        summary.skippedDates.joinToString(separator = ","),
    )
    return if (summary.failedDates.isEmpty() && summary.skippedDates.isEmpty()) 0 else 1
}
