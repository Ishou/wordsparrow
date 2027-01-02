package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import com.bliss.grid.domain.model.Word
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import kotlin.random.Random

class LongConjugationTest {
    @ParameterizedTest
    @CsvSource(
        "MANGERIONS,MANGER,verbe,true",
        "MANGEAIS,MANGER,verbe,true",
        "MANGERAI,MANGER,verbe,true",
        "MANGERA,MANGER,verbe,true",
        "MANGENT,MANGER,verbe,true",
        "MANGEZ,MANGER,verbe,true",
        "RETINT,RETENIR,verbe,true",
        "MANGER,MANGER,verbe,false",
        "MANGEE,MANGER,verbe,false",
        "MANGEANT,MANGER,verbe,false",
        "OUVERTS,OUVRIR,verbe,false",
        "DERATISE,DERATISER,verbe,false",
        "MAISONS,MAISON,nom,false",
        "DORMEZ,DORMIR,verbe,true",
        "DORT,DORMIR,verbe,false",
        "IRONS,ALLER,verbe,false",
    )
    fun `only long finite forms count, not base forms, participles or short words`(
        text: String,
        lemma: String,
        pos: String,
        expected: Boolean,
    ) {
        assertThat(Word(text, "clue", lemma, pos = pos).isLongConjugation()).isEqualTo(expected)
    }

    @ParameterizedTest
    @CsvSource(
        "MANGER,MANGER,verbe,true",
        "FINIR,FINIR,verbe,true",
        "METTRE,METTRE,verbe,true",
        "OUVRE,OUVRIR,verbe,false",
        "ET,ET,verbe,false",
        "TER,TER,abr,false",
        "TER,TER,'',false",
    )
    fun `an infinitive is a verb in its base form with an infinitive ending`(
        text: String,
        lemma: String,
        pos: String,
        expected: Boolean,
    ) {
        assertThat(Word(text, "clue", lemma, pos = pos).isInfinitive()).isEqualTo(expected)
    }

    private val constraints = GridConstraints(width = 9, height = 9, minWordLength = 2)
    private val layout =
        GridGenerator(ListWordRepository(DENSE_SYNTHETIC_WORDS)).let { gen ->
            GridLayout.of(gen.reconstructLayout(gen.generate(constraints, Random(1)) ?: error("dense generation failed"), 9, 9))
        }

    /** The synthetic corpus with one long word in [every] turned into a verb form of another lemma. */
    private fun corpusWithVerbs(every: Int): GridGenerator =
        GridGenerator(
            ListWordRepository(
                DENSE_SYNTHETIC_WORDS.mapIndexed { i, word ->
                    if (word.text.length >= 6 &&
                        i % every == 0
                    ) {
                        Word(word.text, "clue of ${word.text}", lemma = "AUTRE", pos = "verbe")
                    } else {
                        word
                    }
                },
            ),
        )

    private fun GridGenerator.longConjugations(seed: Int): Int =
        fillFromLibrary(listOf(layout), constraints, Random(seed))!!.grid.placements.count { it.word.isLongConjugation() }

    @Test
    fun `a library fill leaves long conjugations out when it can do without them`() {
        assertThat((1..10).sumOf { corpusWithVerbs(every = 2).longConjugations(it) }).isEqualTo(0)
    }

    @Test
    fun `a library fill still uses long conjugations when nothing else fits`() {
        assertThat(corpusWithVerbs(every = 1).longConjugations(seed = 1)).isGreaterThan(0)
    }
}
