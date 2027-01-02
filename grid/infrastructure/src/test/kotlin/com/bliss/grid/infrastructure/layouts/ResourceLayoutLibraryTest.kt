package com.bliss.grid.infrastructure.layouts

import assertk.assertThat
import assertk.assertions.isBetween
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThanOrEqualTo
import assertk.assertions.isLessThan
import com.bliss.grid.domain.generation.GridLayout
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource

class ResourceLayoutLibraryTest {
    private val library = ResourceLayoutLibrary()

    @ParameterizedTest
    @CsvSource("6,8", "11,11", "15,12", "22,15", "28,20")
    fun `ships enough distinct airy layouts for each library size`(
        width: Int,
        height: Int,
    ) {
        val layouts = library.layouts(width, height)
        assertThat(layouts.size).isGreaterThanOrEqualTo(30)
        assertThat(layouts.toSet().size).isEqualTo(layouts.size)
        layouts.forEach { layout ->
            assertThat(layout.width to layout.height).isEqualTo(width to height)
            val blackShare = layout.rows.sumOf { row -> row.count { it == GridLayout.BLACK } }.toDouble() / (width * height)
            assertThat(blackShare).isBetween(0.10, 0.25)
        }
    }

    @ParameterizedTest
    @CsvSource("6,8", "11,11", "15,12", "22,15", "28,20")
    fun `every letter cell touches another one, so it belongs to a word`(
        width: Int,
        height: Int,
    ) {
        val sealed =
            library.layouts(width, height).flatMap { layout ->
                val isLetter = { r: Int, c: Int ->
                    layout.rows
                        .getOrNull(r)
                        ?.getOrNull(c)
                        ?.let { it != GridLayout.BLACK } ?: false
                }
                (0 until height)
                    .flatMap { r -> (0 until width).map { c -> r to c } }
                    .filter { (r, c) ->
                        isLetter(r, c) && !isLetter(r - 1, c) && !isLetter(r + 1, c) && !isLetter(r, c - 1) && !isLetter(r, c + 1)
                    }
            }
        assertThat(sealed).isEmpty()
    }

    @Test
    fun `has enough daily shapes to go three weeks without one coming back`() {
        val layouts = library.layouts(15, 12)
        val daily = layouts.filter { it.hasFewTrappedLetters }
        assertThat(daily.size).isLessThan(layouts.size)
        assertThat(daily.size).isGreaterThanOrEqualTo(30)
    }

    @Test
    fun `a small daily has no clue cells that touch, even by a corner, and no letter between two of them`() {
        library.layouts(6, 8).forEach { layout ->
            val isClue = { r: Int, c: Int -> layout.rows.getOrNull(r)?.getOrNull(c) == GridLayout.BLACK }
            val touching =
                (0 until 8).flatMap { r -> (0 until 6).map { c -> r to c } }.filter { (r, c) ->
                    isClue(r, c) && listOf(0 to 1, 1 to -1, 1 to 0, 1 to 1).any { (dr, dc) -> isClue(r + dr, c + dc) }
                }
            assertThat(touching).isEmpty()
            assertThat(layout.trappedLetters).isEqualTo(0)
        }
    }

    @Test
    fun `has no layout for a size it does not ship`() {
        assertThat(library.layouts(5, 5)).isEmpty()
    }

    @Test
    fun `encoding round-trips`() {
        val layout = GridLayout(listOf("#.#", "...", "#.."))
        assertThat(ResourceLayoutLibrary.decode(ResourceLayoutLibrary.encode(layout))).isEqualTo(layout)
    }
}
