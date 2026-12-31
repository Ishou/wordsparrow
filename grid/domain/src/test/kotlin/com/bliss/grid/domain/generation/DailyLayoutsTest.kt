package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import kotlin.random.Random

class DailyLayoutsTest {
    private fun layout(vararg rows: String) = GridLayout(rows.toList())

    private fun row(clueCells: Int) = "#.".repeat(clueCells).padEnd(17, '.')

    /** A row of [clueCells] clue cells, one letter apart, traps one letter between each two of them. */
    private fun trapping(clueCells: Int) = layout(".".repeat(17), row(clueCells), ".".repeat(17))

    @ParameterizedTest
    @CsvSource(
        "...../#.#../....., 1",
        "...../.#.../...../.#.../....., 1",
        "...../.#.#./...../.#.#./....., 4",
        "#.#.#/...../....., 0",
        "#..../...../#..../....., 0",
        "...../...../#.#.#, 2",
        "...../.#.#./.#.#./....., 2",
        "..#/.../..#/..., 1",
        ".../#.#, 1",
        ".../.##/..., 0",
    )
    fun `counts the letters between two clue cells, but not in the top row or the left column`(
        rows: String,
        expected: Int,
    ) {
        assertThat(layout(*rows.split("/").toTypedArray()).trappedLetters).isEqualTo(expected)
    }

    @Test
    fun `few trapped letters means five at most`() {
        assertThat((5..8).map { trapping(it).trappedLetters to trapping(it).hasFewTrappedLetters })
            .isEqualTo(listOf(4 to true, 5 to true, 6 to false, 7 to false))
    }

    @Test
    fun `a daily leaves recent shapes out, and takes every layout when none is left`() {
        val layouts = (2..8).map(::trapping)
        assertThat(layouts.forDaily(recent = layouts.take(3).toSet())).isEqualTo(layouts.drop(3))
        assertThat(layouts.forDaily(recent = layouts.toSet())).isEqualTo(layouts)
    }

    @Test
    fun `a filled grid gives back the layout it was filled from`() {
        val drawn = layout("#.", "..")
        val words = ListWordRepository(listOf("AX", "BX", "CX").map { Word(it, "clue of $it") })
        val grid = GridGenerator(words).fillFromLibrary(listOf(drawn), GridConstraints(2, 2), Random(1))!!.grid
        assertThat(GridLayout.of(grid)).isEqualTo(drawn)
    }
}
