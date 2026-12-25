package com.bliss.grid.infrastructure.layouts

import assertk.assertThat
import assertk.assertions.isBetween
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThanOrEqualTo
import com.bliss.grid.domain.generation.GridLayout
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource

class ResourceLayoutLibraryTest {
    private val library = ResourceLayoutLibrary()

    @ParameterizedTest
    @CsvSource("11,11", "15,12", "22,15", "28,20")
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
