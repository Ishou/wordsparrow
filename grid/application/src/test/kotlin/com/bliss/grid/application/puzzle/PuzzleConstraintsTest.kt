package com.bliss.grid.application.puzzle

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.domain.generation.DEFAULT_THEME_LIMITS
import com.bliss.grid.domain.generation.Themes
import org.junit.jupiter.api.Test

class PuzzleConstraintsTest {
    @Test
    fun `distilled daily base is bare 15x12 without the ADR-0095 dense knobs`() {
        val base = distilledDailyBaseConstraints()
        assertThat(base.width).isEqualTo(15)
        assertThat(base.height).isEqualTo(12)
        assertThat(base.anchorCount).isEqualTo(0)
        assertThat(base.lTargetHorizontal).isNull()
        assertThat(base.lTargetVertical).isNull()
    }

    @Test
    fun `dailies ban obscure words that grids on demand may hold`() {
        assertThat(distilledDailyBaseConstraints().themeLimits[Themes.OBSCURE]).isEqualTo(0)
        assertThat(dailyPuzzleConstraints().themeLimits).isEqualTo(DEFAULT_THEME_LIMITS + (Themes.OBSCURE to 0))
        assertThat(defaultPuzzleConstraints().themeLimits[Themes.OBSCURE]).isNull()
    }

    @Test
    fun `the small daily is 6x8 and takes no hard, rare or obscure word`() {
        val small = smallDailyConstraints()
        assertThat(small.width to small.height).isEqualTo(6 to 8)
        assertThat(small.withoutHardWords).isTrue()
        assertThat(small.themeLimits[Themes.RARE]).isEqualTo(0)
        assertThat(small.themeLimits[Themes.OBSCURE]).isEqualTo(0)
        assertThat(distilledDailyBaseConstraints().withoutHardWords).isFalse()
    }

    @Test
    fun `default constraints stay at the 28x20 API default`() {
        val defaults = defaultPuzzleConstraints()
        assertThat(defaults.width).isEqualTo(28)
        assertThat(defaults.height).isEqualTo(20)
        assertThat(defaults.anchorCount).isEqualTo(3)
        assertThat(defaults.lTargetHorizontal).isEqualTo(11)
        assertThat(defaults.lTargetVertical).isEqualTo(8)
    }

    @Test
    fun `daily constraints run the smaller 22x15 grid with re-scaled low-density knobs`() {
        val daily = dailyPuzzleConstraints()
        assertThat(daily.width).isEqualTo(22)
        assertThat(daily.height).isEqualTo(15)
        assertThat(daily.anchorCount).isEqualTo(3)
        assertThat(daily.anchorLength).isEqualTo(10)
        assertThat(daily.lTargetHorizontal).isEqualTo(9)
        assertThat(daily.lTargetVertical).isEqualTo(6)
    }
}
