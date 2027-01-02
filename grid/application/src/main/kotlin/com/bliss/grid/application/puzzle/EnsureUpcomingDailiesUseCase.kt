package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.ClueId
import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.generation.LongWordCoverage
import com.bliss.grid.domain.model.ClueCell
import com.bliss.grid.domain.model.Grid
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.LocalDate
import java.util.UUID
import kotlin.math.abs
import kotlin.random.Random

/** Pre-generates the rolling 7-day daily-puzzle window. See ADR-0042. */
class EnsureUpcomingDailiesUseCase(
    private val puzzleRepository: PuzzleRepository,
    private val gridGenerationPort: GridGenerationPort,
    private val dailyPuzzleSelector: DailyPuzzleSelector,
    private val recurrenceMinGapDays: Int = DEFAULT_RECURRENCE_MIN_GAP_DAYS,
    private val recurrenceMaxGapDays: Int = DEFAULT_RECURRENCE_MAX_GAP_DAYS,
    private val maxAttempts: Int = DEFAULT_MAX_ATTEMPTS,
    private val clock: Clock = Clock.systemUTC(),
    private val title: String = LoadOrGeneratePuzzleUseCase.DEFAULT_TITLE,
    private val language: String = LoadOrGeneratePuzzleUseCase.DEFAULT_LANGUAGE,
    private val hintsAllowed: Int = LoadOrGeneratePuzzleUseCase.DEFAULT_HINTS_ALLOWED,
    private val windowDays: Int = DEFAULT_WINDOW_DAYS,
    private val innerAttempts: Int = DEFAULT_INNER_ATTEMPTS,
    private val perAttemptTimeoutMs: Long = DEFAULT_PER_ATTEMPT_TIMEOUT_MS,
    private val bestOfN: Int = DEFAULT_BEST_OF_N,
    /** The other daily of each date, whose clues stay away from this one for [companionGapDays] days on both sides (ADR-0139). */
    private val companionDailies: PuzzleRepository? = null,
    private val companionGapDays: Int = DEFAULT_COMPANION_GAP_DAYS,
) {
    private val log = LoggerFactory.getLogger(EnsureUpcomingDailiesUseCase::class.java)

    // force appends a fresh row even when a current one exists, so a corrected corpus replaces a stale daily (ADR-0081).
    fun execute(
        today: LocalDate,
        force: Boolean = false,
    ): Summary {
        val persistedDates = mutableListOf<LocalDate>()
        val generatedDates = mutableListOf<LocalDate>()
        val failedDates = mutableListOf<LocalDate>()
        val skippedDates = mutableListOf<LocalDate>()

        // Sequential so a just-persisted day is a visible stored neighbor for the next; parallel runs would blind adjacent days to each other.
        // Stop on first failure so a later day never persists having skipped a gap that a retry would have filled.
        var stopped = false
        for (offset in 0 until windowDays) {
            val date = today.plusDays(offset.toLong())
            if (stopped) {
                skippedDates += date
                continue
            }
            if (!force && puzzleRepository.getCurrentForDate(date) != null) {
                log.info("daily_already_persisted date={}", date)
                persistedDates += date
                continue
            }
            val started = clock.millis()
            val (grid, attempts) = generateForDate(date)
            val elapsedMs = clock.millis() - started
            if (grid == null) {
                log.warn(
                    "daily_generation_exhausted date={} attempts={} elapsed_ms={}",
                    date,
                    attempts,
                    elapsedMs,
                )
                failedDates += date
                stopped = true
                continue
            }
            val puzzleId = persistGenerated(date, grid)
            log.info(
                "daily_generated date={} puzzle_id={} attempts={} elapsed_ms={}",
                date,
                puzzleId,
                attempts,
                elapsedMs,
            )
            generatedDates += date
        }
        return Summary(
            persistedDates = persistedDates.toList(),
            generatedDates = generatedDates.toList(),
            failedDates = failedDates.toList(),
            skippedDates = skippedDates.toList(),
        )
    }

    private fun generateForDate(date: LocalDate): Pair<Grid?, Int> {
        val neighbors = neighborGridsByDate(date)
        val cooldownPolicy = cooldownPolicyFor(date, neighbors)
        val recentLayouts = recentLayouts(date, neighbors)
        // Best-of-N (offline pre-gen only): keep highest coverage, ties -> fewest definition cells (ADR-0095 amendment).
        var best: Grid? = null
        var bestCoverage = -1L
        var bestBlack = Int.MAX_VALUE
        var totalAttempts = 0
        for (candidate in 0 until bestOfN.coerceAtLeast(1)) {
            for (attempt in 0 until maxAttempts) {
                totalAttempts++
                val grid =
                    gridGenerationPort.generate(
                        randomSeed = seedFor(date, candidate * maxAttempts + attempt),
                        cooldownPolicy = cooldownPolicy,
                        attempts = innerAttempts,
                        perAttemptTimeoutMs = perAttemptTimeoutMs,
                        recentLayouts = recentLayouts,
                    )
                if (grid != null) {
                    val coverage = LongWordCoverage.coverageOf(grid, PUZZLE_MIN_WORD_LENGTH)
                    val definitionCells = grid.cells.values.count { it is ClueCell }
                    if (coverage > bestCoverage || (coverage == bestCoverage && definitionCells < bestBlack)) {
                        bestCoverage = coverage
                        bestBlack = definitionCells
                        best = grid
                    }
                    break
                }
            }
        }
        return best to totalAttempts
    }

    // Forbid clues used by stored neighbor grids within a random 14..20-day window (ADR-0031 amendment): date-derived, so order-independent and regeneration-safe.
    private fun cooldownPolicyFor(
        date: LocalDate,
        neighborGrids: Map<LocalDate, Grid>,
    ): ClueCooldownPolicy {
        val neighbors = neighborGrids.mapValues { (_, grid) -> cluesOf(grid) }
        val forbidden =
            DailyClueRecurrence.forbiddenPairs(
                targetDate = date,
                neighborPairsByDate = neighbors,
                minGapDays = recurrenceMinGapDays,
                maxGapDays = recurrenceMaxGapDays,
            )
        return ClueCooldownPolicy.fromSet(forbidden + companionClues(date), DailyClueRecurrence.daysSinceShown(date, neighbors))
    }

    private fun companionClues(date: LocalDate): Set<ClueId> {
        val companions = companionDailies ?: return emptySet()
        return (-companionGapDays..companionGapDays).flatMapTo(HashSet()) { offset ->
            companions.getCurrentForDate(date.plusDays(offset.toLong()))?.let { cluesOf(it.puzzle.grid) }.orEmpty()
        }
    }

    private fun cluesOf(grid: Grid): Set<ClueId> = grid.placements.mapTo(HashSet()) { ClueId(it.word.text, it.chosenClue.text) }

    // A shape comes back no sooner than a clue may (ADR-0137).
    private fun recentLayouts(
        date: LocalDate,
        neighborGrids: Map<LocalDate, Grid>,
    ): Set<GridLayout> =
        neighborGrids
            .filterKeys { abs(it.toEpochDay() - date.toEpochDay()) <= recurrenceMaxGapDays }
            .values
            .mapTo(HashSet()) { GridLayout.of(it) }

    private fun neighborGridsByDate(date: LocalDate): Map<LocalDate, Grid> {
        val out = HashMap<LocalDate, Grid>()
        val radius = maxOf(recurrenceMaxGapDays, CLUE_MEMORY_DAYS)
        for (offset in -radius..radius) {
            if (offset == 0) continue
            val neighbor = date.plusDays(offset.toLong())
            val stored = storedNeighbor(neighbor, required = abs(offset) <= recurrenceMaxGapDays) ?: continue
            out[neighbor] = stored.puzzle.grid
        }
        return out
    }

    // Past the refusal window a neighbor only ranks the clues: one that cannot be read must not cost the day its grid.
    private fun storedNeighbor(
        date: LocalDate,
        required: Boolean,
    ): StoredDailyPuzzle? =
        try {
            puzzleRepository.getCurrentForDate(date)
        } catch (e: RuntimeException) {
            if (required) throw e
            log.warn("daily_neighbor_unreadable date={}", date, e)
            null
        }

    private fun persistGenerated(
        date: LocalDate,
        grid: Grid,
    ): UUID {
        // Fresh v7 per generation so a regenerated date never collides with progress keyed on the prior id (ADR-0081).
        val puzzleId = dailyPuzzleSelector.freshDailyId(clock.millis())
        puzzleRepository.insertDaily(
            puzzleId = puzzleId,
            puzzleDate = date,
            stored =
                StoredPuzzle(
                    grid = grid,
                    title = title,
                    language = language,
                    hintsAllowed = hintsAllowed,
                    createdAt = clock.instant(),
                ),
        )
        return puzzleId
    }

    /** Outer stride = innerAttempts so each outer attempt owns a disjoint inner-seed block; 1e9 day stride dwarfs any reasonable outer*inner. */
    internal fun seedFor(
        date: LocalDate,
        attempt: Int,
    ): Long = date.toEpochDay() * SEED_DAY_MULTIPLIER + attempt.toLong() * innerAttempts.toLong()

    data class Summary(
        val persistedDates: List<LocalDate>,
        val generatedDates: List<LocalDate>,
        val failedDates: List<LocalDate>,
        val skippedDates: List<LocalDate>,
    )

    companion object {
        const val DEFAULT_WINDOW_DAYS: Int = 7
        const val DEFAULT_MAX_ATTEMPTS: Int = 20
        const val SEED_DAY_MULTIPLIER: Long = 1_000_000_000L

        /** Adjacent days within this many days never share a clue; the hard floor of the recurrence window (ADR-0031 amendment). */
        const val DEFAULT_RECURRENCE_MIN_GAP_DAYS: Int = 14

        /** Upper bound of the random per-clue recurrence gap (ADR-0031 amendment). */
        const val DEFAULT_RECURRENCE_MAX_GAP_DAYS: Int = 20

        /** Radius of stored grids consulted, so that a word shows its clues in turn (ADR-0123). */
        const val CLUE_MEMORY_DAYS: Int = 90

        /** Days on each side of a date that the two dailies share no clue (ADR-0139). */
        const val DEFAULT_COMPANION_GAP_DAYS: Int = 3

        /** 1 preserves single-shot; the daily worker overrides to 8 (ADR-0095). */
        const val DEFAULT_BEST_OF_N: Int = 1

        /** Cron has time; 50 inner Luby restarts per outer seed is the production-grade budget. */
        const val DEFAULT_INNER_ATTEMPTS: Int = 50

        /** Cron-friendly per-attempt timeout (vs production route's 5s default). */
        const val DEFAULT_PER_ATTEMPT_TIMEOUT_MS: Long = 15_000L
    }
}

/** Stubbable seam over [GeneratePuzzleUseCase] so worker tests do not pay CSP solver cost. */
fun interface GridGenerationPort {
    fun generate(
        randomSeed: Long,
        cooldownPolicy: ClueCooldownPolicy,
        attempts: Int,
        perAttemptTimeoutMs: Long,
        recentLayouts: Set<GridLayout>,
    ): Grid?
}

fun GeneratePuzzleUseCase.asGridGenerationPort(): GridGenerationPort =
    GridGenerationPort { randomSeed, cooldownPolicy, attempts, perAttemptTimeoutMs, _ ->
        executeWithOutcome(
            cooldownPolicy = cooldownPolicy,
            randomFactory = { attempt -> Random(randomSeed + attempt) },
            attemptsOverride = attempts,
            perAttemptTimeoutMsOverride = perAttemptTimeoutMs,
        ).grid
    }

// Distilled variant (ADR-0117): generateDistilled manages its own attempt/timeout budget, unlike the base port.
fun GeneratePuzzleUseCase.asDistilledGridGenerationPort(): GridGenerationPort =
    GridGenerationPort { randomSeed, cooldownPolicy, _, _, recentLayouts ->
        executeDistilled(cooldownPolicy = cooldownPolicy, random = Random(randomSeed), recentLayouts = recentLayouts)
    }

// The small daily (ADR-0139): like the distilled port, it manages its own attempts.
fun GeneratePuzzleUseCase.asLibraryGridGenerationPort(): GridGenerationPort =
    GridGenerationPort { randomSeed, cooldownPolicy, _, _, recentLayouts ->
        executeFromLibrary(cooldownPolicy = cooldownPolicy, random = Random(randomSeed), recentLayouts = recentLayouts)
    }
