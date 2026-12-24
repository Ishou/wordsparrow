package com.bliss.grid.domain.generation

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource

class GridLayoutTest {
    @Test
    fun `survives a round trip through cells`() {
        val layout = GridLayout(listOf("#.#.", "....", "#..#"))
        assertThat(GridLayout.of(layout.toCells())).isEqualTo(layout)
        assertThat(layout.width to layout.height).isEqualTo(4 to 3)
    }

    @ParameterizedTest
    @ValueSource(strings = ["", "#.", "#.|...", "#.|.x"])
    fun `rejects malformed rows`(rows: String) {
        assertFailure { GridLayout(rows.split("|")) }.isInstanceOf(IllegalArgumentException::class)
    }
}
