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
    fun `a daily draws from the layouts with at most five trapped letters`() {
        val few = trapping(clueCells = 6)
        val many = trapping(clueCells = 7)
        assertThat(listOf(few.trappedLetters, many.trappedLetters)).isEqualTo(listOf(5, 6))
        assertThat(listOf(many, few).forDaily(recent = emptySet())).isEqualTo(listOf(few))
    }

    @Test
    fun `a daily leaves recent shapes out, and gives up few trapped letters before it repeats one`() {
        val layouts = (2..8).map(::trapping)
        assertThat(layouts.forDaily(recent = setOf(layouts[0], layouts[2]))).isEqualTo(listOf(layouts[1], layouts[3], layouts[4]))
        assertThat(layouts.forDaily(recent = layouts.take(5).toSet())).isEqualTo(layouts.drop(5))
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
