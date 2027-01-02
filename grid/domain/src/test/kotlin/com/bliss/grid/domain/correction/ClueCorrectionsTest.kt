package com.bliss.grid.domain.correction

import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import assertk.assertions.isSameInstanceAs
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import org.junit.jupiter.api.Test

class ClueCorrectionsTest {
    private fun word(
        text: String,
        vararg clues: WordClue,
    ): Word = Word(text = text, clues = clues.toList())

    @Test
    fun `replace rewrites the matching clue text and leaves others untouched`() {
        val subject = word("PARIS", WordClue("Capitale de la Fance"), WordClue("Ville lumiere", theme = "geo"))
        val correction =
            ClueCorrection(
                kind = ClueCorrection.Kind.REPLACE,
                oldClueText = "Capitale de la Fance",
                newClueText = "Capitale de la France",
            )

        val result = ClueCorrections(listOf(correction)).applyTo(subject)!!

        assertThat(result.clues).hasSize(2)
        assertThat(result.clues[0].text).isEqualTo("Capitale de la France")
        assertThat(result.clues[1].text).isEqualTo("Ville lumiere")
    }

    @Test
    fun `replace preserves the matched clue theme`() {
        val subject = word("EST", WordClue("Point cardinal", theme = "compass"))
        val correction =
            ClueCorrection(
                kind = ClueCorrection.Kind.REPLACE,
                oldClueText = "Point cardinal",
                newClueText = "Direction du soleil levant",
            )

        val result = ClueCorrections(listOf(correction)).applyTo(subject)!!

        assertThat(result.clues[0].theme).isEqualTo("compass")
    }

    @Test
    fun `forbid drops the matching clue when others survive`() {
        val subject = word("EST", WordClue("Verbe etre"), WordClue("Point cardinal", theme = "compass"))
        val correction =
            ClueCorrection(kind = ClueCorrection.Kind.FORBID_CLUE, oldClueText = "Verbe etre")

        val result = ClueCorrections(listOf(correction)).applyTo(subject)!!

        assertThat(result.clues).hasSize(1)
        assertThat(result.clues[0].text).isEqualTo("Point cardinal")
    }

    @Test
    fun `forbid returns null when it would empty the word`() {
        val subject = word("PARIS", WordClue("Capitale"))
        val correction =
            ClueCorrection(kind = ClueCorrection.Kind.FORBID_CLUE, oldClueText = "Capitale")

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isNull()
    }

    @Test
    fun `non-matching clue text leaves the word unchanged`() {
        val subject = word("PARIS", WordClue("Capitale"))
        val correction =
            ClueCorrection(
                kind = ClueCorrection.Kind.REPLACE,
                oldClueText = "Autre chose",
                newClueText = "Nouvelle",
            )

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isSameInstanceAs(subject)
    }

    @Test
    fun `wordText narrows the correction to the named word only`() {
        val subject = word("OR", WordClue("Metal precieux"))
        val correction =
            ClueCorrection(
                kind = ClueCorrection.Kind.REPLACE,
                oldClueText = "Metal precieux",
                wordText = "AS",
                newClueText = "Nouvelle",
            )

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isSameInstanceAs(subject)
    }

    @Test
    fun `blocklist drops the named word regardless of its clues`() {
        val subject = word("GROSMOT", WordClue("Une definition"), WordClue("Une autre", theme = "x"))
        val correction = ClueCorrection(kind = ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "GROSMOT")

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isNull()
    }

    @Test
    fun `blocklist leaves a different word untouched`() {
        val subject = word("PARIS", WordClue("Capitale"))
        val correction = ClueCorrection(kind = ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "GROSMOT")

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isSameInstanceAs(subject)
    }

    @Test
    fun `blocklist folds the word before matching`() {
        val subject = word("GROSMOT", WordClue("Une definition"))
        val correction = ClueCorrection(kind = ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "grosmot")

        assertThat(ClueCorrections(listOf(correction)).applyTo(subject)).isNull()
    }

    @Test
    fun `wordText matches case-insensitively against the folded word`() {
        val subject = word("OR", WordClue("Metal precieux"))
        val correction =
            ClueCorrection(
                kind = ClueCorrection.Kind.REPLACE,
                oldClueText = "Metal precieux",
                wordText = "or",
                newClueText = "Metal jaune",
            )

        val result = ClueCorrections(listOf(correction)).applyTo(subject)!!
        assertThat(result.clues[0].text).isEqualTo("Metal jaune")
    }

    private fun replace(
        old: String,
        new: String,
        word: String? = null,
    ) = ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = old, newClueText = new, wordText = word)

    private fun corrected(
        clue: String,
        vararg history: ClueCorrection,
    ): String? =
        ClueCorrections(history.toList())
            .applyTo(word("OR", WordClue(clue)))
            ?.clues
            ?.single()
            ?.text

    @Test
    fun `a later correction of a corrected clue applies to the original text too`() {
        assertThat(corrected("A", replace("A", "B"), replace("B", "C"))).isEqualTo("C")
    }

    @Test
    fun `the newest of two corrections of the same clue wins`() {
        assertThat(corrected("A", replace("A", "B"), replace("A", "C"))).isEqualTo("C")
    }

    @Test
    fun `a correction followed by its opposite settles on the latest text`() {
        val history = arrayOf(replace("A", "B"), replace("B", "A"))

        assertThat(corrected("A", *history)).isEqualTo("A")
        assertThat(corrected("B", *history)).isEqualTo("A")
    }

    @Test
    fun `a clue forbidden after being corrected is dropped from its original text`() {
        val forbid = ClueCorrection(ClueCorrection.Kind.FORBID_CLUE, oldClueText = "B")

        assertThat(corrected("A", replace("A", "B"), forbid)).isNull()
    }

    @Test
    fun `the current text of a clue follows the corrections of its word alone`() {
        val history = ClueCorrections(listOf(replace("A", "B").copy(wordText = "OR"), replace("B", "C").copy(wordText = "OR")))

        assertThat(history.currentText("A", "OR")).isEqualTo("C")
        assertThat(history.currentText("A", "FER")).isEqualTo("A")
    }

    @Test
    fun `a corrected word keeps its lemma, separators and part of speech`() {
        val subject = Word(text = "PORTESCLES", clues = listOf(WordClue("A")), lemma = "PORTECLES", separators = listOf(6), pos = "nom")

        val result = ClueCorrections(listOf(replace("A", "B"))).applyTo(subject)!!

        assertThat(result).isEqualTo(Word("PORTESCLES", listOf(WordClue("B")), "PORTECLES", listOf(6), "nom"))
    }

    @Test
    fun `two clues corrected to the same text collapse into one`() {
        val subject = word("OR", WordClue("A"), WordClue("B"))

        assertThat(ClueCorrections(listOf(replace("A", "B"))).applyTo(subject)!!.clues).hasSize(1)
    }
}
