package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.BlackMover
import com.bliss.grid.domain.generation.CellArray
import com.bliss.grid.domain.generation.Clock
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.SurfaceLemmas
import com.bliss.grid.domain.generation.SystemClock
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import kotlin.random.Random

sealed interface AuthorGridResult {
    /** Every entry is in [grid], with its own clue; it has the smallest size found to hold them in its share of the time. */
    data class Built(
        val grid: Grid,
    ) : AuthorGridResult

    /** No size held every entry. [leftOut], never empty, is a suggestion: without it the others held, or no try was left to tell. */
    data class DoesNotFit(
        val leftOut: List<AuthorEntry>,
    ) : AuthorGridResult
}

/** Builds a grid around the words of its author (ADR-0132). Thread-safe; it keeps the lexicon, so one instance serves every call. */
class AuthorGridGenerator(
    private val repository: WordRepository,
    private val clock: Clock = SystemClock,
) {
    private class Index(
        val revision: Int,
        val lexicon: Lexicon,
        val surfaceLemmas: SurfaceLemmas,
    ) {
        val fragments = LetterFragments(lexicon)
    }

    @Volatile private var cached: Index? = null

    private fun index(): Index {
        val revision = repository.revision()
        cached?.takeIf { it.revision == revision }?.let { return it }
        return synchronized(this) {
            cached?.takeIf { it.revision == revision }
                ?: Index(revision, Lexicon(repository), repository.surfaceLemmas()).also { cached = it }
        }
    }

    /** Stops at [budgetMs], but for the first reading of the lexicon. The same [seed] gives the same result unless time cuts a size short. */
    fun generate(
        entries: AuthorEntries,
        seed: Long,
        budgetMs: Long = DEFAULT_BUDGET_MS,
        cooldownPolicy: ClueCooldownPolicy = ClueCooldownPolicy.Inert,
    ): AuthorGridResult = Call(entries, Random(seed), budgetMs, cooldownPolicy).run()

    private enum class Size(
        val width: Int,
        val height: Int,
        /** Lists with more letters never held in the trials. */
        val mostLetters: Int,
        val layouts: Int,
        /** Share of the budget spent when the search at this size must stop. */
        val until: Double,
    ) {
        SMALL(10, 10, mostLetters = 50, layouts = 20, until = 0.15),
        MEDIUM(12, 12, mostLetters = 68, layouts = 40, until = 0.4),
        LARGE(15, 12, mostLetters = 95, layouts = 120, until = 0.75),
        ;

        fun mayHold(words: List<AuthorWord>): Boolean =
            words.sumOf { it.word.text.length } <= mostLetters && words.all { it.word.text.length <= maxOf(width, height) }
    }

    private inner class Call(
        entries: AuthorEntries,
        private val random: Random,
        private val budgetMs: Long,
        private val cooldownPolicy: ClueCooldownPolicy,
    ) {
        private val startNs = clock.nanoTime()
        private val index = index()
        private val candidates = PatternCandidates(index.lexicon)
        private val words = entries.entries.map(::authorWord)

        private fun authorWord(entry: AuthorEntry): AuthorWord {
            val known = repository.findByText(entry.answer)
            val word = Word(entry.answer, listOf(WordClue(entry.clue)), known?.lemma, entry.separators)
            return AuthorWord(entry, word, known != null)
        }

        private fun deadline(share: Double): Long = startNs + (budgetMs * share * NS_PER_MS).toLong()

        fun run(): AuthorGridResult {
            for (size in Size.entries) {
                if (!size.mayHold(words)) continue
                search(size, words, size.layouts, deadline(size.until), polished = true)?.let { return AuthorGridResult.Built(it) }
            }
            return AuthorGridResult.DoesNotFit(leftOut().map { it.entry })
        }

        /** The fewest words to take out, long ones mostly, found by building grids without them. */
        private fun leftOut(): List<AuthorWord> {
            val longest = words.sortedByDescending { it.word.text.length }
            val fewest = (1 until words.size).firstOrNull { Size.LARGE.mayHold(longest.drop(it)) } ?: (words.size - 1)
            for (out in fewest until words.size) {
                repeat(LAYOUTS_PER_REMOVAL) {
                    if (clock.nanoTime() > deadline(1.0)) return longest.take(out)
                    val removed = words.sortedByDescending { it.word.text.length + random.nextDouble() * REMOVAL_JITTER }.take(out)
                    val grid = search(Size.LARGE, words - removed.toSet(), layouts = 1, deadline(1.0), polished = false)
                    if (grid != null) return words.filter { it in removed }
                }
            }
            return longest.dropLast(1)
        }

        private fun search(
            size: Size,
            words: List<AuthorWord>,
            layouts: Int,
            deadlineNs: Long,
            polished: Boolean,
        ): Grid? {
            val filler = AuthorGridFiller(index.lexicon, index.surfaceLemmas, cooldownPolicy, clock, deadlineNs)
            repeat(layouts) {
                if (clock.nanoTime() > deadlineNs) return null
                val board = AuthorBoard(size.width, size.height, index.fragments, random)
                if (!board.placeAll(words)) return@repeat
                val cost = LayoutCost(board, candidates)
                val annealer = LayoutAnnealer(board, cost, random) { clock.nanoTime() > deadlineNs }
                val grid = settle(board, annealer, cost, filler) ?: return@repeat
                return if (polished) polish(board, cost, grid) else grid
            }
            return null
        }

        /** Anneals until the layout breaks no rule, then loosens it a little after each failed fill. */
        private fun settle(
            board: AuthorBoard,
            annealer: LayoutAnnealer,
            cost: LayoutCost,
            filler: AuthorGridFiller,
        ): Grid? {
            var valid = annealer.improve(20_000, temperature = 6.0, BLACK_SHARE)
            if (!valid && cost.broken <= NEARLY_VALID) valid = annealer.improve(12_000, temperature = 5.0, BLACK_SHARE)
            for (round in 1..LOOSENINGS) {
                if (!valid) return null
                filler.fill(board, random, FILL_ATTEMPTS)?.let { return it }
                valid = annealer.improve(3_000, temperature = 2.5, BLACK_SHARE + round * LOOSENING)
            }
            return null
        }

        /** Drops or moves clue cells while the grid still fills, so that it reads like the others. */
        private fun polish(
            board: AuthorBoard,
            cost: LayoutCost,
            grid: Grid,
        ): Grid {
            val deadlineNs = minOf(deadline(1.0), clock.nanoTime() + (budgetMs * POLISH_SHARE * NS_PER_MS).toLong())
            val filler = AuthorGridFiller(index.lexicon, index.surfaceLemmas, cooldownPolicy, clock, deadlineNs)
            var best = grid
            var moves = POLISH_MOVES
            BlackMover.improve(
                board.toCells(),
                SHORTEST_WORD,
                index.lexicon,
                random,
                running = { moves-- > 0 && clock.nanoTime() < deadlineNs },
            ) { cells ->
                val filled = refill(board, cost, cells, filler)
                if (filled != null) best = filled
                filled != null
            }
            return best
        }

        private fun refill(
            board: AuthorBoard,
            cost: LayoutCost,
            cells: CellArray,
            filler: AuthorGridFiller,
        ): Grid? {
            val before = board.black.copyOf()
            cost.evaluate(BLACK_SHARE)
            val sharedBefore = cost.sharedLongClues
            if (board.adopt(cells)) {
                cost.evaluate(BLACK_SHARE)
                if (cost.broken == 0 && cost.sharedLongClues <= sharedBefore) filler.fill(board, random, 3)?.let { return it }
            }
            before.copyInto(board.black)
            return null
        }
    }

    companion object {
        const val DEFAULT_BUDGET_MS: Long = 20_000
        private const val NS_PER_MS = 1_000_000.0
        private const val BLACK_SHARE = 0.24
        private const val NEARLY_VALID = 3
        private const val LOOSENINGS = 6
        private const val LOOSENING = 0.01
        private const val FILL_ATTEMPTS = 6
        private const val POLISH_MOVES = 800
        private const val POLISH_SHARE = 0.2
        private const val LAYOUTS_PER_REMOVAL = 4
        private const val REMOVAL_JITTER = 6.0
    }
}
