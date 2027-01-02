package com.bliss.grid.worker

import com.bliss.grid.application.puzzle.DailySize
import com.bliss.grid.application.puzzle.EnsureUpcomingDailiesUseCase
import com.bliss.grid.application.puzzle.GridGenerationPort
import com.bliss.grid.infrastructure.persistence.DailyPuzzleStore
import org.slf4j.LoggerFactory
import java.time.LocalDate

private val log = LoggerFactory.getLogger("com.bliss.grid.worker.DailiesRun")

/** Which dailies a run makes. [force] appends a fresh grid even when a day has one (ADR-0081); [startOffset] moves the first day. */
internal data class DailiesRun(
    val sizes: List<DailySize>,
    val force: Boolean = false,
    val startOffset: Int = 0,
    val largeWindowDays: Int = EnsureUpcomingDailiesUseCase.DEFAULT_WINDOW_DAYS,
)

/** Null when [args] ask for something else. A replacement is for the large daily only (ADR-0139). */
internal fun dailiesRun(args: Array<String>): DailiesRun? =
    when {
        args.contains("--regenerate-dailies") ->
            DailiesRun(
                sizes = listOf(DailySize.LARGE),
                force = true,
                startOffset = intArg(args, "--start-offset", 0),
                largeWindowDays = intArg(args, "--window-days", EnsureUpcomingDailiesUseCase.DEFAULT_WINDOW_DAYS),
            )
        // The large one first: the small one reads its clues.
        args.contains("--ensure-dailies") -> DailiesRun(sizes = listOf(DailySize.LARGE, DailySize.SMALL))
        else -> null
    }

/** Makes every size, whatever happens to the other; the highest exit code is the one of the job (ADR-0139). */
internal fun makeDailies(
    run: DailiesRun,
    dailies: DailyPuzzleStore,
    largePort: GridGenerationPort,
    smallPort: GridGenerationPort,
    today: LocalDate,
    distill: Boolean,
): Int {
    val first = today.plusDays(run.startOffset.toLong())
    return run.sizes.maxOf { size ->
        try {
            when (size) {
                DailySize.LARGE ->
                    executeAndExit(dailies, largePort, first, force = run.force, windowDays = run.largeWindowDays, distill = distill)
                DailySize.SMALL -> executeSmallDailies(dailies, smallPort, first)
            }
        } catch (e: Exception) {
            log.error("event=dailies_run_failed size={}", size, e)
            1
        }
    }
}
