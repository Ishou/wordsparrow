package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import kotlin.random.Random

class HardWordsApartTest {
    private class Repository(
        words: List<String>,
        private val hard: Set<String>,
    ) : WordRepository by ListWordRepository(words.map { Word(it, "clue of $it") }) {
        override fun hardWords(): Set<String> = hard
    }

    private fun fill(
        layout: GridLayout,
        words: List<String>,
        hard: Set<String>,
        seed: Int,
        rulesLifted: Boolean = false,
    ): List<String> =
        GridGenerator(Repository(words, hard))
            .fillFromLibrary(listOf(layout), GridConstraints(layout.width, layout.height), Random(seed))!!
            .also { assertThat(it.rulesLifted).isEqualTo(rulesLifted) }
            .grid
            .placements
            .map { it.word.text }

    // One word across and one word down share their last letter.
    private val crossing = GridLayout(listOf("#.", ".."))

    // The third letter of the second row stands between two clue cells.
    private val trapped = GridLayout(listOf("#.#.#", "#....", "..#.."))
    private val around = listOf("ALB", "CMD", "NE", "FB", "DE")

    @Test
    fun `two hard words do not cross while an easier one fits`() {
        repeat(20) { seed ->
            assertThat(fill(crossing, listOf("AX", "BX", "CX", "DX"), hard = setOf("AX", "BX", "CX"), seed)).contains("DX")
        }
    }

    @Test
    fun `a hard word leaves a letter between two clue cells to an easier one`() {
        repeat(20) { seed ->
            assertThat(fill(trapped, around + listOf("LEMN", "LIMN", "LOMN"), hard = setOf("LIMN", "LOMN"), seed)).contains("LEMN")
        }
    }

    // On a board of five by five, a word whose only uncrossed letter stands at the given place.
    @ParameterizedTest
    @CsvSource("0,2,false,false", "2,0,false,false", "4,2,false,true", "2,4,true,false", "1,1,true,true", "3,3,true,true")
    fun `letters at the edge of the board are not trapped`(
        row: Int,
        column: Int,
        trappedAcross: Boolean,
        trappedDown: Boolean,
    ) {
        assertThat(slotWithFreeLetter(SlotAxis.HORIZONTAL, row, column).hasTrappedLetter(5, 5)).isEqualTo(trappedAcross)
        assertThat(slotWithFreeLetter(SlotAxis.VERTICAL, row, column).hasTrappedLetter(5, 5)).isEqualTo(trappedDown)
    }

    private fun slotWithFreeLetter(
        axis: SlotAxis,
        row: Int,
        column: Int,
    ): Slot {
        val across = axis == SlotAxis.HORIZONTAL
        val free = if (across) column else row
        return Slot(
            sid = 0,
            axis = axis,
            cluePosition = Position(Row(0), Column(0)),
            direction = if (across) Direction.RIGHT else Direction.DOWN,
            row = if (across) row else 0,
            col = if (across) 0 else column,
            length = 5,
            cells = List(5) { if (across) Position(Row(row), Column(it)) else Position(Row(it), Column(column)) },
            crossings = List(5) { if (it == free) mutableListOf() else mutableListOf(1 to 0) },
            domain = LongArray(0),
        )
    }

    @Test
    fun `the grid still fills when only hard words fit`() {
        assertThat(
            fill(crossing, listOf("AX", "BX"), hard = setOf("AX", "BX"), seed = 1, rulesLifted = true),
        ).containsExactlyInAnyOrder("AX", "BX")
        assertThat(fill(trapped, around + "LIMN", hard = setOf("LIMN"), seed = 1, rulesLifted = true)).contains("LIMN")
    }

    @Test
    fun `without a list the fill does not change`() {
        val words = around + listOf("LEMN", "LIMN", "LOMN")
        val before = GridGenerator(ListWordRepository(words.map { Word(it, "clue of $it") }))
        repeat(20) { seed ->
            val expected =
                before
                    .fillFromLibrary(
                        listOf(trapped),
                        GridConstraints(5, 3),
                        Random(seed),
                    )!!
                    .grid.placements
                    .map { it.word.text }
            assertThat(fill(trapped, words, hard = emptySet(), seed)).isEqualTo(expected)
        }
    }

    @Test
    fun `the largest grids do not keep hard words apart`() {
        assertThat(GridConstraints(width = 15, height = 12).hardWordsApart).isTrue()
        assertThat(GridConstraints(width = 28, height = 20).hardWordsApart).isFalse()
    }
}
