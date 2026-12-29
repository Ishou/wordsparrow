package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.isCloseTo
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import assertk.assertions.isSameInstanceAs
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test

class PatternCandidatesTest {
    private val candidates = PatternCandidates(Lexicon(ListWordRepository(listOf("BAL", "BOL", "SOL", "OS").map { Word(it, "x") })))

    @Test
    fun `a pattern gives the number of words that match and their letters at each place`() {
        val found = checkNotNull(candidates.of(".OL"))
        assertThat(found.logCount).isCloseTo(0.301, 0.001)
        assertThat(found.shares.map { shares -> shares.indices.filter { shares[it] > 0f }.associate { 'A' + it to shares[it] } })
            .isEqualTo(listOf(mapOf('B' to 0.5f, 'S' to 0.5f), mapOf('O' to 1f), mapOf('L' to 1f)))
        assertThat(checkNotNull(candidates.of("...")).logCount).isCloseTo(0.477, 0.001)
    }

    @Test
    fun `a pattern no word matches gives nothing, every time it is asked`() {
        repeat(2) { assertThat(candidates.of("Z..")).isNull() }
        assertThat(candidates.of("....")).isNull()
        assertThat(candidates.of("B..")).isSameInstanceAs(candidates.of("B.."))
    }
}
