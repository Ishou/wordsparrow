package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource
import kotlin.random.Random

class WithoutHardWordsTest {
    private class Repository(
        words: List<String>,
        private val hard: Set<String>,
    ) : WordRepository by ListWordRepository(words.map { Word(it, "clue of $it") }) {
        override fun hardWords(): Set<String> = hard
    }

    // One word across and one word down share their last letter.
    private val crossing = GridLayout(listOf("#.", ".."))
    private val constraints = GridConstraints(crossing.width, crossing.height, withoutHardWords = true)

    // With a single attempt, the first one is also the last, which lifts the other word rules.
    private fun fill(
        words: List<String>,
        hard: Set<String>,
        seed: Int,
        layoutAttempts: Int,
    ): LibraryResult? =
        GridGenerator(Repository(words, hard))
            .fillFromLibrary(listOf(crossing), constraints, Random(seed), layoutAttempts = layoutAttempts)

    @ParameterizedTest
    @CsvSource("4,false", "1,true")
    fun `a hard word never enters the grid, even when the other rules are lifted`(
        layoutAttempts: Int,
        rulesLifted: Boolean,
    ) {
        repeat(20) { seed ->
            val filled = fill(listOf("AX", "BX", "CX", "DX", "EX"), hard = setOf("AX", "BX", "CX"), seed, layoutAttempts)!!
            assertThat(filled.rulesLifted).isEqualTo(rulesLifted)
            assertThat(filled.grid.placements.map { it.word.text }).containsExactlyInAnyOrder("DX", "EX")
        }
    }

    @ParameterizedTest
    @ValueSource(ints = [4, 1])
    fun `no grid rather than a hard word`(layoutAttempts: Int) {
        assertThat(fill(listOf("AX", "BX"), hard = setOf("AX"), seed = 1, layoutAttempts)).isNull()
    }

    @Test
    fun `hard words stay allowed unless asked otherwise`() {
        assertThat(GridConstraints(width = 6, height = 8).withoutHardWords).isEqualTo(false)
    }
}
