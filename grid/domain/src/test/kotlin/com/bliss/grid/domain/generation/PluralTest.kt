package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import kotlin.random.Random

class PluralTest {
    @ParameterizedTest
    @CsvSource(
        "MAISONS,MAISON,nom,true",
        "BIJOUX,BIJOU,nom,true",
        "CHEVAUX,CHEVAL,nom,true",
        "BLEUES,BLEU,adj,true",
        "ACTRICE,ACTEUR,nom,false",
        "SOURIS,SOURIS,nom,false",
        "OSES,OSER,verbe,false",
        "FINIES,FINIR,verbe,false",
        "OS,O,nom,false",
        "ANS,AN,nom,false",
        "RUES,RUE,'',false",
    )
    fun `nouns and adjectives of four letters or more, away from their base form`(
        text: String,
        lemma: String,
        pos: String,
        expected: Boolean,
    ) {
        assertThat(Word(text, "clue", lemma, pos = pos).isPlural()).isEqualTo(expected)
    }

    @ParameterizedTest
    @CsvSource("11,11,3", "15,12,4", "22,15,8")
    fun `the cap follows the size of the grid`(
        width: Int,
        height: Int,
        expected: Int,
    ) {
        assertThat(GridConstraints(width, height).maxPlurals).isEqualTo(expected)
    }

    @Test
    fun `the largest grids treat plurals like any word`() {
        assertThat(GridConstraints(width = 28, height = 20).maxPlurals).isEqualTo(Int.MAX_VALUE)
        assertThat(GridConstraints(width = 28, height = 20).pluralsLast).isFalse()
        assertThat(GridConstraints(width = 22, height = 15).pluralsLast).isTrue()
    }

    @Test
    fun `a plural past the cap is refused until one leaves the grid`() {
        val acceptor = WordAcceptor(emptyMap(), ClueCooldownPolicy.Inert, maxPlurals = 1)
        val houses = Word("MAISONS", "Foyers", "MAISON", pos = "nom")
        val jewels = Word("BIJOUX", "Parures", "BIJOU", pos = "nom")
        val house = Word("MAISON", "Foyer", "MAISON", pos = "nom")

        acceptor.recordPlacement(houses, houses.clues.first())
        assertThat(acceptor.accepts(jewels)).isFalse()
        assertThat(acceptor.accepts(Word("CHAT", "Félin", pos = "nom"))).isTrue()

        acceptor.removePlacement(houses, houses.clues.first())
        assertThat(acceptor.accepts(jewels)).isTrue()

        acceptor.recordPlacement(house, house.clues.first())
        assertThat(acceptor.accepts(jewels)).isTrue()
    }

    private val constraints = GridConstraints(width = 5, height = 2, minWordLength = 4)

    // The pairs of letters one above the other are too short to be words here.
    private val twoWords = GridLayout(listOf("#....", "#...."))
    private val streets = Word("RUES", "Voies", "RUE", pos = "nom")
    private val walls = Word("MURS", "Cloisons", "MUR", pos = "nom")

    private fun pluralsIn(vararg words: Word): Set<Int> =
        (1..20).mapTo(HashSet()) { seed ->
            GridGenerator(ListWordRepository(words.toList()))
                .fillFromLibrary(listOf(twoWords), constraints, Random(seed))!!
                .grid
                .placements
                .count { it.word.isPlural() }
        }

    @Test
    fun `a library fill keeps to the cap`() {
        assertThat(pluralsIn(streets, walls, Word("OSES", "Tentes", "OSER", pos = "verbe"))).isEqualTo(setOf(1))
    }

    @Test
    fun `plurals come after words of another kind`() {
        assertThat(pluralsIn(streets, Word("MURE", "Fruit", pos = "nom"), Word("ROSE", "Fleur", pos = "nom"))).isEqualTo(setOf(0))
    }

    @Test
    fun `a library fill still goes past the cap when nothing else fits`() {
        assertThat(pluralsIn(streets, walls)).isEqualTo(setOf(2))
    }
}
