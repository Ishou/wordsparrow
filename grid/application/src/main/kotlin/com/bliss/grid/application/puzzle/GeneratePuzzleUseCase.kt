package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.generation.Clock
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.GenerationMetrics
import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.GridGenerator
import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.generation.LIBRARY_LAYOUT_ATTEMPTS
import com.bliss.grid.domain.generation.LayoutLibrary
import com.bliss.grid.domain.generation.LongWordCoverage
import com.bliss.grid.domain.generation.SystemClock
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.generation.forDaily
import com.bliss.grid.domain.model.Grid
import org.slf4j.LoggerFactory
import java.util.concurrent.Callable
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors
import kotlin.random.Random

/**
 * Generates a fresh interlocked grid for a single puzzle request.
 *
 * Strategy: early-abandon + retry with a *self-calibrating* per-attempt
 * timeout. Most successful attempts complete in O(median) wall time on
 * the host machine; pathological puzzles (~15% on the production corpus)
 * run for orders of magnitude longer with no payoff. Setting the
 * per-attempt timeout to a multiple of the recent successful-attempt
 * median lets the latter abandon quickly and retry with a fresh seed,
 * which usually succeeds in O(median) again. Net wall time for the
 * worst-case user request drops from 5s+ to ~10× median.
 *
 * The cutoff adapts to host capacity automatically — a slow CI runner's
 * median is high, so its cutoff is high in absolute ms, but the same
 * ratio. No tunable that needs per-machine adjustment.
 *
 * Cold start (no successes recorded yet): uses
 * [DEFAULT_MAX_ATTEMPT_TIMEOUT_MS] for the first few attempts. Once
 * [warmupCount] successes are captured, switches to the calibrated
 * cutoff = [cutoffMultiplier] × observed median, clamped to
 * [[minAttemptTimeoutMs], [maxAttemptTimeoutMs]].
 */
class GeneratePuzzleUseCase(
    wordRepository: WordRepository,
    private val defaults: GridConstraints,
    private val maxAttempts: Int = DEFAULT_MAX_ATTEMPTS,
    private val cutoffMultiplier: Int = 10,
    private val minAttemptTimeoutMs: Long = 200,
    private val maxAttemptTimeoutMs: Long = DEFAULT_MAX_ATTEMPT_TIMEOUT_MS,
    private val warmupCount: Int = 3,
    private val rollingWindow: Int = 20,
    private val clock: Clock = SystemClock,
    /** Number of candidate grids to generate per request; the highest-coverage one is served (ADR-0095 amendment). */
    private val bestOfN: Int = DEFAULT_BEST_OF_N,
    private val generationParallelism: Int = Runtime.getRuntime().availableProcessors(),
    private val layoutLibrary: LayoutLibrary = LayoutLibrary.Empty,
) {
    private val log = LoggerFactory.getLogger(GeneratePuzzleUseCase::class.java)
    private val generator = GridGenerator(wordRepository, clock)

    // Bounded daemon pool for parallel best-of-N; lazy so single-shot callers never allocate it.
    private val generationPool: ExecutorService by lazy {
        Executors.newFixedThreadPool(generationParallelism.coerceAtLeast(1)) { runnable ->
            Thread(runnable, "puzzle-gen").apply { isDaemon = true }
        }
    }

    /**
     * Recent successful attempt wall times (ms). Kept synchronized — callers
     * can run [execute] concurrently from a Ktor route, and the calibration
     * window is shared across requests so successful generations from any
     * thread inform every thread's cutoff.
     */
    private val recentSuccessMs = ArrayDeque<Long>()

    fun execute(
        width: Int? = null,
        height: Int? = null,
        cooldownPolicy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
    ): Grid? {
        fromLibrary(width ?: defaults.width, height ?: defaults.height, cooldownPolicy)?.let { return it }
        val n = bestOfN.coerceAtLeast(1)
        if (n == 1) return executeWithOutcome(width, height, cooldownPolicy).grid
        // N candidates run on a pool sized to available cores; wall time is ceil(N/pool-size) x one generation, not N=1 (ADR-0095 amendment).
        val futures =
            (0 until n).map { candidate ->
                generationPool.submit(
                    Callable {
                        executeWithOutcome(
                            width = width,
                            height = height,
                            cooldownPolicy = cooldownPolicy,
                            randomFactory = { attempt -> Random(clock.nanoTime() + candidate * CANDIDATE_SEED_STRIDE + attempt) },
                        ).grid
                    },
                )
            }
        val grids = futures.mapNotNull { runCatching { it.get() }.getOrNull() }
        return LongWordCoverage.bestByCoverage(grids, defaults.minWordLength)
    }

    // ADR-0117 library path; null sends the request to the dense generator. Only a daily has [recentLayouts] to leave out (ADR-0137).
    private fun fromLibrary(
        width: Int,
        height: Int,
        cooldownPolicy: ClueCooldownPolicy,
        random: Random = Random(clock.nanoTime()),
        recentLayouts: Set<GridLayout>? = null,
    ): Grid? {
        val daily = recentLayouts != null
        val layouts = layoutLibrary.layouts(width, height).forDaily(recentLayouts.orEmpty())
        if (layouts.isEmpty()) return null
        val started = clock.currentTimeMillis()
        val filled =
            generator.fillFromLibrary(
                layouts,
                defaults.copy(width = width, height = height),
                random,
                cooldownPolicy,
                layoutAttempts = if (daily) DAILY_LAYOUT_ATTEMPTS else LIBRARY_LAYOUT_ATTEMPTS,
                fewTrappedFirst = daily,
            )
        val elapsedMs = clock.currentTimeMillis() - started
        if (filled == null) {
            log.warn("event=layout_library_exhausted width={} height={} elapsed_ms={}", width, height, elapsedMs)
        } else {
            log.info(
                "event=layout_library_filled width={} height={} elapsed_ms={} rules_lifted={}",
                width,
                height,
                elapsedMs,
                filled.rulesLifted,
            )
        }
        return filled?.grid
    }

    /** Daily pre-gen path (ADR-0117): a refined library layout, else a layout distilled on the spot. */
    fun executeDistilled(
        width: Int? = null,
        height: Int? = null,
        cooldownPolicy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
        random: Random = Random(clock.nanoTime()),
        recentLayouts: Set<GridLayout> = emptySet(),
    ): Grid? {
        val constraints =
            defaults.copy(
                width = width ?: defaults.width,
                height = height ?: defaults.height,
            )
        fromLibrary(constraints.width, constraints.height, cooldownPolicy, random, recentLayouts)?.let { return it }
        val result = generator.generateDistilled(constraints, random, bestOfN = bestOfN.coerceAtLeast(1), cooldownPolicy = cooldownPolicy)
        if (result?.usedCooldownFallback == true) {
            log.warn(
                "distilled_puzzle_cooldown_fallback width={} height={}",
                constraints.width,
                constraints.height,
            )
        }
        return result?.grid
    }

    /** Library layouts only, so that no fallback brings a hard word back; a clue seen lately comes before a day without a grid (ADR-0139). */
    fun executeFromLibrary(
        cooldownPolicy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
        random: Random = Random(clock.nanoTime()),
        recentLayouts: Set<GridLayout> = emptySet(),
    ): Grid? {
        fromLibrary(defaults.width, defaults.height, cooldownPolicy, random, recentLayouts)?.let { return it }
        val rankedOnly = ClueCooldownPolicy.fromSet(emptySet(), cooldownPolicy.daysSinceShown)
        return fromLibrary(defaults.width, defaults.height, rankedOnly, random, recentLayouts)?.also {
            log.warn("event=library_cooldown_fallback width={} height={}", defaults.width, defaults.height)
        }
    }

    /**
     * Run the retry loop and return the full [AttemptOutcome] — attempts count,
     * per-attempt wall time, per-attempt metrics, total time.
     *
     * [randomFactory] controls how each retry's `Random` is seeded. The default
     * uses the injected [clock]'s nanos so retries get well-spread seeds in
     * production; bench tests override this for deterministic, reproducible runs.
     */
    fun executeWithOutcome(
        width: Int? = null,
        height: Int? = null,
        cooldownPolicy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
        randomFactory: (attempt: Int) -> Random = { Random(clock.nanoTime() + it) },
        attemptsOverride: Int? = null,
        perAttemptTimeoutMsOverride: Long? = null,
    ): AttemptOutcome {
        val constraints =
            defaults.copy(
                width = width ?: defaults.width,
                height = height ?: defaults.height,
            )
        val effectiveAttempts = attemptsOverride ?: maxAttempts
        val perAttemptMs = ArrayList<Long>(effectiveAttempts)
        val perAttemptMetrics = ArrayList<GenerationMetrics>(effectiveAttempts)
        repeat(effectiveAttempts) { attempt ->
            val random = randomFactory(attempt)
            val timeoutMs = perAttemptTimeoutMsOverride ?: perAttemptTimeoutMs()
            val started = clock.currentTimeMillis()
            val metrics = GenerationMetrics()
            val grid =
                generator.generate(
                    constraints,
                    random,
                    metrics = metrics,
                    timeoutMs = timeoutMs,
                    cooldownPolicy = cooldownPolicy,
                )
            val elapsed = clock.currentTimeMillis() - started
            perAttemptMs += elapsed
            perAttemptMetrics += metrics
            if (grid != null) {
                recordSuccess(elapsed)
                return AttemptOutcome(
                    grid = grid,
                    attempts = attempt + 1,
                    perAttemptMs = perAttemptMs.toList(),
                    perAttemptMetrics = perAttemptMetrics.toList(),
                    totalMs = perAttemptMs.sum(),
                )
            }
            log.warn(
                "puzzle_generation_retry attempt={} width={} height={} timeout_ms={}",
                attempt + 1,
                constraints.width,
                constraints.height,
                timeoutMs,
            )
        }
        return AttemptOutcome(
            grid = null,
            attempts = effectiveAttempts,
            perAttemptMs = perAttemptMs.toList(),
            perAttemptMetrics = perAttemptMetrics.toList(),
            totalMs = perAttemptMs.sum(),
        )
    }

    private fun perAttemptTimeoutMs(): Long {
        // Snapshot the rolling window under lock; compute median outside.
        val sample =
            synchronized(recentSuccessMs) {
                if (recentSuccessMs.size < warmupCount) return maxAttemptTimeoutMs
                recentSuccessMs.toLongArray()
            }
        sample.sort()
        val median = sample[sample.size / 2]
        return (median * cutoffMultiplier).coerceIn(minAttemptTimeoutMs, maxAttemptTimeoutMs)
    }

    private fun recordSuccess(elapsedMs: Long) {
        synchronized(recentSuccessMs) {
            recentSuccessMs.addLast(elapsedMs)
            while (recentSuccessMs.size > rollingWindow) recentSuccessMs.removeFirst()
        }
    }

    companion object {
        /**
         * Default retry cap. With the shipped layout defaults
         * ([GenerationKnobs.DEFAULT_BLACK_RATIO] = 0.14, no bias) measured
         * avg attempts-to-success is ~3, so 10 leaves ample headroom.
         * Callers opting into [GridConstraints.longWordBias] should pass
         * a higher value (`50`) to absorb the longer tail.
         */
        const val DEFAULT_MAX_ATTEMPTS: Int = 10

        /** Single-shot by default; the on-demand wiring opts into best-of-N (see Module.kt). */
        const val DEFAULT_BEST_OF_N: Int = 1

        /** The daily job has time, and a slow pod needs more tries before one lifts the word rules (ADR-0137). */
        private const val DAILY_LAYOUT_ATTEMPTS = 10

        /** Per-candidate seed offset so concurrent best-of-N runs never share a seed. */
        private const val CANDIDATE_SEED_STRIDE: Long = 1_000_003L

        /**
         * Default per-attempt deadline. Single-attempt p90 ≈ 4.5s under
         * the shipped defaults; 5s is the right ceiling for a Luby
         * attempt to either land or give up so the next retry can start
         * with a fresh seed.
         */
        const val DEFAULT_MAX_ATTEMPT_TIMEOUT_MS: Long = 5_000L
    }
}
