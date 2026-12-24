package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import org.junit.jupiter.api.Test

class GridConstraintsPlayfulCapTest {
    @Test
    fun `the playful cap grows with the grid and keeps the other theme caps`() {
        val limits = GridConstraints(width = 15, height = 12).effectiveThemeLimits

        assertThat(GridConstraints(width = 11, height = 11).effectiveThemeLimits[Themes.PLAYFUL]).isEqualTo(6)
        assertThat(limits[Themes.PLAYFUL]).isEqualTo(9)
        assertThat(limits - Themes.PLAYFUL).isEqualTo(DEFAULT_THEME_LIMITS)
    }

    @Test
    fun `an explicit playful cap wins over the size-based one`() {
        val constraints = GridConstraints(width = 11, height = 11, themeLimits = mapOf(Themes.PLAYFUL to 0))

        assertThat(constraints.effectiveThemeLimits[Themes.PLAYFUL]).isEqualTo(0)
    }
}
