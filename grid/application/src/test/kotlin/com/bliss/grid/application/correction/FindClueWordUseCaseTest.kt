package com.bliss.grid.application.correction

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.domain.model.Grid
import org.junit.jupiter.api.Test
import java.util.UUID

class FindClueWordUseCaseTest {
    @Test
    fun `finds the one word that has the clue`() {
        assertThat(current("note", painAndAile("note", "aile d'avion"))).isEqualTo("PAIN")
    }

    @Test
    fun `an unknown grid or a clue that is not on it finds nothing`() {
        val finder = finder(painAndAile("note", "autre"))

        assertThat(finder.current(UUID.randomUUID(), "note")).isInstanceOf(ClueWord.NotOnPuzzle::class)
        assertThat(finder.current(PUZZLE_ID, "absente")).isInstanceOf(ClueWord.NotOnPuzzle::class)
    }

    @Test
    fun `two words with the same clue are not told apart`() {
        assertThat(finder(painAndAile("note", "note")).current(PUZZLE_ID, "note")).isInstanceOf(ClueWord.OnSeveralWords::class)
    }

    @Test
    fun `a grid that waits for its backfill is found by the corrected text`() {
        val finder = finder(painAndAile("nte", "autre"), replace("nte", "note", "PAIN"))

        val found = finder.current(PUZZLE_ID, "note") as ClueWord.Found

        assertThat(found.word).isEqualTo("PAIN")
        assertThat(found.storedText).isEqualTo("nte")
    }

    @Test
    fun `a text corrected since is refused, whether or not the grid was patched`() {
        val correction = replace("nte", "note", "PAIN")

        for (stored in listOf("nte", "note")) {
            assertThat(finder(painAndAile(stored, "autre"), correction).current(PUZZLE_ID, "nte"))
                .isInstanceOf(ClueWord.AlreadyCorrected::class)
        }
    }

    @Test
    fun `the correction of another word with the same clue does not count`() {
        assertThat(current("note", painAndAile("note", "autre"), replace("note", "son", "DO"))).isEqualTo("PAIN")
    }

    @Test
    fun `a clue that came back after a reversal is found`() {
        assertThat(current("nte", painAndAile("note", "autre"), replace("note", "nte", "PAIN"))).isEqualTo("PAIN")
    }

    @Test
    fun `the word that had the clue is found before and after the grid is patched`() {
        val correction = replace("nte", "note", "PAIN")

        for (stored in listOf("nte", "note")) {
            assertThat(finder(painAndAile(stored, "autre"), correction).everHad(PUZZLE_ID, "nte")).isEqualTo("PAIN")
        }
    }

    @Test
    fun `the word that had a clue is unknown when two words had it`() {
        assertThat(finder(painAndAile("note", "nte"), replace("nte", "note", "PAIN")).everHad(PUZZLE_ID, "nte")).isNull()
    }

    private fun current(
        clue: String,
        grid: Grid,
        vararg corrections: ClueCorrection,
    ): String = (finder(grid, *corrections).current(PUZZLE_ID, clue) as ClueWord.Found).word

    private fun finder(
        grid: Grid,
        vararg corrections: ClueCorrection,
    ) = FindClueWordUseCase(storing(grid)) { corrections.toList() }
}
