package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.each
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isGreaterThan
import assertk.assertions.isLessThan
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import kotlin.random.Random

class AuthorBoardTest {
    private val fragments = LetterFragments(Lexicon(ListWordRepository(listOf("OSE", "TABLE", "RARE").map { Word(it, "x") })))

    private fun board(
        width: Int = 9,
        height: Int = 8,
        seed: Int = 1,
    ) = AuthorBoard(width, height, fragments, Random(seed))

    private fun across(
        text: String,
        row: Int,
        column: Int,
    ) = Spot(authorWord(text), row, column, across = true)

    private fun down(
        text: String,
        row: Int,
        column: Int,
    ) = Spot(authorWord(text), row, column, across = false)

    private fun boardWith(vararg spots: Spot) = board().also { it.layOut(spots.toList()) }

    @Test
    fun `fragments are the runs of two to four letters inside known words`() {
        assertThat(listOf("OS", "SE", "OSE", "TABL", "ABLE").all { it in fragments }).isTrue()
        assertThat(listOf("TABLE", "SO", "O", "ES").filter { it in fragments }).isEmpty()
    }

    @Test
    fun `an empty board is its frame of alternating clue cells`() {
        assertThat(board(5, 4).drawn()).containsExactly("#.#.#", ".....", "#....", ".....")
        assertThat(board(5, 4).freeCells).isEqualTo(listOf(6, 7, 8, 9, 11, 12, 13, 14, 16, 17, 18, 19))
    }

    @Test
    fun `a word is laid between its clue cell and a closing one`() {
        val board = boardWith(across("OSE", 2, 3), down("RARE", 0, 7))
        assertThat(board.drawn().take(5)).containsExactly("#.#.#.#R#", ".......A.", "#.#OSE#R.", ".......E.", "#......#.")
        assertThat(board.pinned[2 * 9 + 2] && board.pinned[2 * 9 + 6] && board.pinned[4 * 9 + 7]).isTrue()
        assertThat(board.freeCells.filter { it in listOf(20, 21, 24, 43) }).isEmpty()
    }

    @Test
    fun `a word starts at the edge only beside a clue cell of the frame`() {
        assertThat(board().score(across("OSE", 1, 0))).isNotNull()
        assertThat(board().score(across("OSE", 2, 0))).isNull()
        assertThat(board().score(down("OSE", 0, 3))).isNotNull()
        assertThat(board().score(down("OSE", 0, 4))).isNull()
        assertThat(board().score(across("OSE", 0, 1))).isNull()
        assertThat(board().score(across("OSE", 3, 1))).isNull()
        assertThat(board().score(across("OSE", 2, 1))).isNotNull()
    }

    @Test
    fun `a word stays inside the grid and needs no closing cell at the far edge`() {
        assertThat(board().score(across("OSE", 3, 6))).isEqualTo(-1.0)
        assertThat(board().score(across("OSE", 3, 5))).isEqualTo(-2.0)
        assertThat(board().score(across("OSE", 3, 7))).isNull()
        // Nothing can start right of the last cell nor below it.
        assertThat(board().score(across("OSE", 7, 5))).isNull()
    }

    @Test
    fun `words share a letter or do not meet`() {
        val board = boardWith(across("OSE", 3, 3))
        assertThat(checkNotNull(board.score(down("RARE", 0, 5)))).isEqualTo(3.0)
        assertThat(board.score(down("RARE", 1, 5))).isNull()
        assertThat(board.score(across("SEL", 3, 4))).isNull()
        assertThat(board.score(across("OR", 3, 6))).isNull()
    }

    @Test
    fun `side by side words may only form runs the lexicon knows`() {
        val board = boardWith(across("OSE", 3, 3))
        assertThat(checkNotNull(board.score(across("SE", 4, 3)))).isLessThan(-3.0)
        assertThat(board.score(across("BE", 4, 3))).isNull()
    }

    @Test
    fun `crossing two words the lexicon lacks costs more than laying them apart`() {
        val board = boardWith(across("?OSE", 3, 3))
        val crossing = checkNotNull(board.score(down("?RARE", 0, 5)))
        assertThat(crossing).isLessThan(checkNotNull(board.score(down("?RARE", 0, 1))))
        assertThat(checkNotNull(board.score(down("RARE", 0, 5)))).isGreaterThan(crossing)
        assertThat(checkNotNull(boardWith(across("OSE", 3, 3)).score(down("?RARE", 0, 5)))).isGreaterThan(crossing)
    }

    @Test
    fun `every word laid is whole, closed on both sides and leaves the frame alone`() {
        val words = listOf("TABLE", "RARE", "OSE", "BAL").map(::authorWord)
        val boards = (0 until 40).map { board(seed = it) }.filter { it.placeAll(words) }
        assertThat(boards.size).isGreaterThan(30)
        for (board in boards) {
            assertThat(board.spots.map { it.word.word.text }.toSet()).isEqualTo(words.map { it.word.text }.toSet())
            for (spot in board.spots) {
                val step = if (spot.across) 1 else board.width
                val line = (0 until spot.word.word.text.length).map { spot.row * board.width + spot.column + it * step }
                assertThat(line.map { board.letters[it] }.joinToString("")).isEqualTo(spot.word.word.text)
                assertThat(line.filter { board.black[it] }).isEmpty()
                val edges =
                    listOfNotNull(
                        (line.first() - step).takeIf { (if (spot.across) spot.column else spot.row) > 0 },
                        (line.last() + step).takeIf { it < board.size && (!spot.across || it % board.width > 0) },
                    )
                assertThat(edges).each { it.transform { cell -> board.pinned[cell] && board.black[cell] }.isTrue() }
            }
            val frame = (0 until board.size).filter(board::isFrame).filter { board.black[it] != ((it % 9 + it / 9) % 2 == 0) }
            assertThat(frame).isEmpty()
        }
    }

    @Test
    fun `a word without room is refused, whichever turn it takes`() {
        assertThat(board(5, 4).placeAll(listOf(authorWord("TABLEAUX")))).isFalse()
        assertThat(board(4, 4).placeAll(listOf("TABLE", "OSE").map(::authorWord))).isFalse()
    }

    @Test
    fun `relocating moves one word, and a saved board comes back as it was`() {
        val board = board()
        assertThat(board.placeAll(listOf(authorWord("TABLE"), authorWord("RARE")))).isTrue()
        val saved = board.save()
        val before = board.drawn()
        val kept = board.spots.first()
        assertThat(generateSequence { board.relocate(board.spots.last()) }.take(5).all { it }).isTrue()
        assertThat(board.spots.size).isEqualTo(2)
        assertThat(board.spots.map { it.word }.toSet()).isEqualTo(saved.spots.map { it.word }.toSet())
        assertThat(kept in saved.spots).isTrue()
        board.restore(saved)
        assertThat(board.drawn()).isEqualTo(before)
        assertThat(board.spots).isEqualTo(saved.spots)
    }
}
