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

internal const val SMALL_DAILY_TITLE: String = "Petite grille du jour"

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
