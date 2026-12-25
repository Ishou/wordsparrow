package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Grid
import kotlin.math.ceil
import kotlin.random.Random

/** Mines layouts that fill in several different ways: a fully distilled layout refills with nearly the same words (ADR-0117). */
class LayoutMiner(
    repository: WordRepository,
    private val clock: Clock = SystemClock,
) {
    private val generator = GridGenerator(repository, clock)
    private val lexicon = Lexicon(repository)

    /** The airiest layout that passes [admits], or null when none does; past [budgetMs] every further removal is refused. */
    fun mine(
        constraints: GridConstraints,
        random: Random,
        budgetMs: Long,
    ): GridLayout? {
        val deadlineNs = clock.nanoTime() + budgetMs * 1_000_000L
        val dense = generator.generate(constraints, random) ?: return null
        val start = generator.reconstructLayout(dense, constraints.width, constraints.height)
        val fill = filler(constraints, random)
        val accepted = mutableListOf(start)
        BackoffDistiller.distill(start, constraints.minWordLength, lexicon) { candidate ->
            val kept = clock.nanoTime() < deadlineNs && refillsVaried(PROBE_FILLS) { fill(candidate, PROBE_TIMEOUT_MS) }
            if (kept) accepted += candidate.copy()
            kept
        }
        return airiestAdmitted(
            accepted,
        ) { cells -> fewZigzags(cells) && admits { fill(cells, LIBRARY_FILL_TIMEOUT_MS) } }?.let(GridLayout::of)
    }

    /** [layout] with fewer touching blacks, or null when no better layout passes [admits]; both halves get [budgetMs]. */
    fun refine(
        layout: GridLayout,
        constraints: GridConstraints,
        random: Random,
        budgetMs: Long,
    ): GridLayout? {
        val fill = filler(constraints, random)
        val searchEndNs = clock.nanoTime() + budgetMs * 1_000_000L
        val start = layout.toCells()
        val found =
            BlackMover.improve(
                start,
                constraints.minWordLength,
                lexicon,
                random,
                running = { clock.nanoTime() < searchEndNs },
            ) { cells -> (0 until REFINE_FILLS).all { fill(cells, REFINE_TIMEOUT_MS) != null } }
        val admissionEndNs = clock.nanoTime() + budgetMs * 1_000_000L
        return found
            .map { it to BlackMover.flaws(it) }
            .filter { (_, flaws) -> flaws < BlackMover.flaws(start) }
            .sortedBy { (_, flaws) -> flaws }
            .firstOrNull { (cells, _) -> clock.nanoTime() < admissionEndNs && admits { fill(cells, LIBRARY_FILL_TIMEOUT_MS) } }
            ?.let { (cells, _) -> GridLayout.of(cells) }
    }

    private fun filler(
        constraints: GridConstraints,
        random: Random,
    ): (CellArray, Long) -> Grid? =
        { cells, timeoutMs ->
            generator.fillLayout(
                cells,
                constraints.minWordLength,
                Random(random.nextLong()),
                timeoutMs,
                randomOpenings = LIBRARY_RANDOM_OPENINGS,
            )
        }

    companion object {
        private const val REFINE_FILLS = 3
        private const val REFINE_TIMEOUT_MS = 300L
        private const val CELLS_PER_ZIGZAG = 200.0
        private const val PROBE_FILLS = 4
        private const val PROBE_TIMEOUT_MS = 500L
        private const val MIN_DISTINCT_SHARE = 0.7
        private const val ADMISSION_FILLS = 20
        private const val MAX_ADMISSION_FAILURES = 1
        private const val MAX_MEAN_SHARED_WORDS = 0.25
        private const val MAX_PAIR_SHARED_WORDS = 0.5

        /** True when every one of [fills] succeeds and enough of their words differ. */
        internal fun refillsVaried(
            fills: Int,
            fill: () -> Grid?,
        ): Boolean {
            val words = ArrayList<String>()
            repeat(fills) { words += (fill() ?: return false).placements.map { it.word.text } }
            return words.toSet().size >= MIN_DISTINCT_SHARE * words.size
        }

        /** Distilling stops at the edge of what fills, so walk back from the last removal to the first layout that holds. */
        internal fun <T> airiestAdmitted(
            accepted: List<T>,
            admitted: (T) -> Boolean,
        ): T? = accepted.lastOrNull(admitted)

        /** At most the printed rate (ADR-0117), rounded up. */
        internal fun fewZigzags(cells: CellArray): Boolean =
            BackoffDistiller.countZigzags(cells) <= ceil(cells.width * cells.height / CELLS_PER_ZIGZAG).toInt()

        /** Fresh fills: a layout is dropped when it resists filling, or when two games on it would look alike. */
        internal fun admits(fill: () -> Grid?): Boolean {
            val fills = mutableListOf<Grid>()
            repeat(ADMISSION_FILLS) { tried ->
                fill()?.let(fills::add)
                if (tried + 1 - fills.size > MAX_ADMISSION_FAILURES) return false
            }
            return looksVaried(fills.map { grid -> grid.placements.map { it.word.text }.toSet() })
        }

        /** Bounds the worst pair too: the mean hides a layout that is varied overall but now and then repeats a whole grid. */
        internal fun looksVaried(fills: List<Set<String>>): Boolean {
            val shares =
                fills.flatMapIndexed {
                    i,
                    a,
                    ->
                    fills.drop(i + 1).map { b -> a.intersect(b).size.toDouble() / minOf(a.size, b.size) }
                }
            return shares.average() <= MAX_MEAN_SHARED_WORDS && shares.max() <= MAX_PAIR_SHARED_WORDS
        }
    }
}
