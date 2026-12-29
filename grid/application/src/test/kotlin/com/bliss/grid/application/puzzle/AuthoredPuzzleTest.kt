package com.bliss.grid.application.puzzle

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** Which words of a grid are its author's (ADR-0132 §3). */
class AuthoredPuzzleTest {
    private val entries = listOf(AuthoredEntry("Léa", "La fêtée"), AuthoredEntry("Belle-mère", "Reine"), AuthoredEntry("judo", "Sport"))

    /** One word per row, in the order given. */
    private fun authorWords(vararg placed: Pair<String, String>): List<String> {
        val placements =
            placed.mapIndexed { row, (letters, clue) ->
                WordPlacement(Word(letters, clue), Position(Row(row), Column(0)), Direction.RIGHT)
            }
        val grid = Grid.fromPlacements(width = 12, height = placed.size, placements = placements)
        return AuthoredPuzzle(UUID.randomUUID(), UUID.randomUUID(), "Camille", entries, grid, Instant.EPOCH)
            .authorPlacements
            .map { it.word.text }
    }

    @Test
    fun `the author's words are found by the letters of their cells`() {
        assertThat(authorWords("JUDO" to "Sport", "DRAGON" to "Crache du feu", "BELLEMERE" to "Reine", "LEA" to "La fêtée"))
            .isEqualTo(listOf("JUDO", "BELLEMERE", "LEA"))
    }

    @Test
    fun `a word of the site with the clue of an author's word stays the site's`() {
        assertThat(authorWords("GALA" to "La fêtée", "LEA" to "La fêtée")).isEqualTo(listOf("LEA"))
    }

    @Test
    fun `the letters of one entry under the clue of another, or of none, are not the author's`() {
        assertThat(authorWords("LEA" to "Sport", "JUDO" to "Art martial")).isEmpty()
    }
}
