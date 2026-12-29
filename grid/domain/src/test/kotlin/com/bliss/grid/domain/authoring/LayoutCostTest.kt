package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.isBetween
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import assertk.assertions.isLessThan
import com.bliss.grid.domain.generation.BlackCellLayout
import com.bliss.grid.domain.generation.CellArray
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.generation.SlotRegistry
import com.bliss.grid.domain.generation.TemplateSynthesizer
import com.bliss.grid.domain.generation.structuralLexicon
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import kotlin.random.Random

class LayoutCostTest {
    private val anyWord = structuralLexicon(maxLen = 12)

    private fun board(
        lexicon: Lexicon,
        width: Int = 9,
        height: Int = 8,
    ) = AuthorBoard(width, height, LetterFragments(lexicon), Random(1))

    private fun costOf(
        lexicon: Lexicon,
        board: AuthorBoard,
        blackShare: Double = 0.2,
    ): Double = LayoutCost(board, PatternCandidates(lexicon)).evaluate(blackShare)

    private fun obeysTheRules(cells: CellArray): Boolean {
        val rows = (0 until cells.height).map { r -> (0 until cells.width).joinToString("") { if (cells.isBlack(r, it)) "#" else "." } }
        val columns = (0 until cells.width).map { c -> rows.map { it[c] }.joinToString("") }
        val everyCell = (0 until cells.height).flatMap { r -> (0 until cells.width).map { r to it } }
        return SlotRegistry.build(cells, anyWord, 2) != null &&
            (rows + columns).none { "###" in it } &&
            everyCell.none { (r, c) -> BlackCellLayout.isVerticalClamp(cells, r, c) || BlackCellLayout.isHorizontalClamp(cells, r, c) } &&
            !BlackCellLayout.disconnectsWhite(cells)
    }

    @Test
    fun `a layout breaks no rule exactly when the rest of the generator would take it`() {
        val verdicts =
            (0 until 600).map { seed ->
                val random = Random(seed)
                val template =
                    TemplateSynthesizer.synthesize(11, 10, 2, maxRun = 9, blackFraction = 0.24, random, anyWord) ?: return@map null
                val board = board(anyWord, 11, 10)
                board.toCells().let { frame ->
                    for (i in 0 until 110) {
                        board.black[i] =
                            frame.isBlack(i / 11, i % 11) ||
                            template.isBlack(i / 11, i % 11)
                    }
                }
                repeat(seed % 4) { board.freeCells.random(random).let { board.black[it] = !board.black[it] } }
                val cost = LayoutCost(board, PatternCandidates(anyWord)).apply { evaluate(0.2) }
                val expected = obeysTheRules(board.toCells())
                assertThat(cost.broken == 0, "seed $seed:\n${board.drawn().joinToString("\n")}").isEqualTo(expected)
                expected
            }
        assertThat(verdicts.count { it == true }).isGreaterThan(100)
        assertThat(verdicts.count { it == false }).isGreaterThan(100)
    }

    @Test
    fun `a run no word can fill breaks a rule, and so does a crossing no two words share`() {
        val lexicon = Lexicon(ListWordRepository(listOf("AAA", "BBBB").map { Word(it, "x") }))
        val board = board(lexicon, 4, 3)
        val cost = LayoutCost(board, PatternCandidates(lexicon)).apply { evaluate(0.2) }
        // Rows and columns 1 of the 4 by 3 grid: BBBB across, AAA down on two columns, and no word of two letters at row 2.
        assertThat(cost.broken).isBetween(3, 5)
        val alike = Lexicon(ListWordRepository(listOf("AAA", "AAAA").map { Word(it, "x") }))
        assertThat(LayoutCost(board, PatternCandidates(alike)).apply { evaluate(0.2) }.broken).isLessThan(cost.broken)
    }

    @Test
    fun `the cost grows as the share of clue cells leaves its target`() {
        val board = board(anyWord)
        val actual = board.black.count { it } / board.size.toDouble()
        val onTarget = costOf(anyWord, board, actual)
        assertThat(costOf(anyWord, board, actual + 0.1) - onTarget).isBetween(7.1, 7.3)
        assertThat(costOf(anyWord, board, actual - 0.05) - onTarget).isBetween(3.5, 3.7)
    }

    @Test
    fun `a long clue is better off in a cell of its own`() {
        fun shared(length: Int): Int {
            val board = board(anyWord)
            board.layOut(listOf(Spot(authorWord("OSE", "c".repeat(length)), 2, 1, across = true)))
            // The clue cell (2,0) also asks the word of row 3.
            return LayoutCost(board, PatternCandidates(anyWord)).apply { evaluate(0.2) }.sharedLongClues
        }
        assertThat(shared(20)).isEqualTo(0)
        assertThat(shared(21)).isEqualTo(1)
    }

    @Test
    fun `two words the lexicon lacks are better off apart`() {
        fun crossing(
            across: String,
            down: String,
        ): Double {
            val board = board(anyWord)
            board.layOut(listOf(Spot(authorWord(across), 3, 3, across = true), Spot(authorWord(down), 0, 5, across = false)))
            return costOf(anyWord, board)
        }
        assertThat(crossing("?OSE", "?RARE") - crossing("OSE", "?RARE")).isEqualTo(6.0)
        assertThat(crossing("?OSE", "RARE")).isEqualTo(crossing("OSE", "RARE"))
    }

    @Test
    fun `runs with more words to choose from cost less`() {
        fun lexicon(count: Int) = Lexicon(ListWordRepository(sixLetterWords.groupBy { it.text.length }.flatMap { it.value.take(count) }))
        val many = lexicon(300)
        val few = lexicon(20)
        assertThat(costOf(many, board(many))).isLessThan(costOf(few, board(few)))
    }
}
