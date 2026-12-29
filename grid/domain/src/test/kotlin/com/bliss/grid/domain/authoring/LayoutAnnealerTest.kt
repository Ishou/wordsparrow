package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isGreaterThan
import assertk.assertions.isTrue
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.generation.SlotRegistry
import org.junit.jupiter.api.Test
import kotlin.random.Random

class LayoutAnnealerTest {
    private val lexicon = Lexicon(ListWordRepository(sixLetterWords))
    private val fragments = LetterFragments(lexicon)
    private val words = listOf("TARTE", "RISETTE", "SATIRE", "ARTISTE").map(::authorWord)

    private fun improve(
        seed: Int,
        moves: Int = 6_000,
        outOfTime: () -> Boolean = { false },
    ): Pair<AuthorBoard, Boolean> {
        val random = Random(seed)
        val board = AuthorBoard(11, 10, fragments, random)
        assertThat(board.placeAll(words)).isTrue()
        val valid = LayoutAnnealer(board, LayoutCost(board, PatternCandidates(lexicon)), random, outOfTime).improve(moves, 6.0, 0.24)
        return board to valid
    }

    @Test
    fun `most boards end on a layout the filler can take, with every author word whole`() {
        val results = (0 until 10).map { improve(it) }
        assertThat(results.count { it.second }).isGreaterThan(5)
        for ((board, valid) in results) {
            assertThat(SlotRegistry.build(board.toCells(), lexicon, 2) != null || !valid).isTrue()
            assertThat(board.spots.map { it.word }.toSet()).isEqualTo(words.toSet())
            for (spot in board.spots) {
                val step = if (spot.across) 1 else board.width
                val cells =
                    spot.word.word.text.indices
                        .map { spot.row * board.width + spot.column + it * step }
                assertThat(cells.map { board.letters[it] }.joinToString("")).isEqualTo(spot.word.word.text)
                assertThat(cells.any { board.black[it] }).isFalse()
            }
            assertThat((0 until board.size).any { board.pinned[it] && !board.black[it] }).isFalse()
        }
    }

    @Test
    fun `it moves author words as well as clue cells`() {
        val random = Random(3)
        val board = AuthorBoard(11, 10, fragments, random).apply { placeAll(words) }
        val before = board.spots.toSet()
        LayoutAnnealer(board, LayoutCost(board, PatternCandidates(lexicon)), random) { false }.improve(6_000, 6.0, 0.24)
        assertThat(board.spots.toSet() == before).isFalse()
    }

    @Test
    fun `the board never ends worse than it started`() {
        val random = Random(4)
        val board = AuthorBoard(11, 10, fragments, random).apply { placeAll(words) }
        val cost = LayoutCost(board, PatternCandidates(lexicon))
        val before = cost.evaluate(0.24)
        LayoutAnnealer(board, cost, random) { false }.improve(40, 50.0, 0.24)
        assertThat(cost.evaluate(0.24) <= before).isTrue()
    }

    @Test
    fun `out of time, it leaves the board as it was`() {
        val random = Random(2)
        val board = AuthorBoard(11, 10, fragments, random).apply { placeAll(words) }
        val before = board.drawn()
        LayoutAnnealer(board, LayoutCost(board, PatternCandidates(lexicon)), random) { true }.improve(6_000, 6.0, 0.24)
        assertThat(board.drawn()).isEqualTo(before)
    }

    @Test
    fun `it stops during the search once out of time`() {
        val random = Random(2)
        val board = AuthorBoard(11, 10, fragments, random).apply { placeAll(words) }
        var reads = 0
        LayoutAnnealer(board, LayoutCost(board, PatternCandidates(lexicon)), random) { ++reads == 3 }.improve(6_000, 6.0, 0.24)
        assertThat(reads).isEqualTo(3)
    }

    @Test
    fun `the same seed gives the same layout`() {
        assertThat(improve(2).first.drawn()).isEqualTo(improve(2).first.drawn())
    }
}
