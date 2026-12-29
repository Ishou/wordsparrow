package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isIn
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEmpty
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import io.kotest.property.Arb
import io.kotest.property.arbitrary.element
import io.kotest.property.arbitrary.list
import io.kotest.property.arbitrary.map
import io.kotest.property.arbitrary.string
import io.kotest.property.checkAll
import kotlinx.coroutines.runBlocking
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.junit.jupiter.params.provider.ValueSource

class AuthorEntriesTest {
    private val others = listOf(AuthorEntryInput("Léa", "La fêtée"), AuthorEntryInput("judo", "Sport du mercredi"))

    private fun of(
        word: String,
        clue: String = "Définition",
    ): AuthorEntriesResult = AuthorEntries.of(listOf(AuthorEntryInput(word, clue)) + others)

    private fun entry(
        word: String,
        clue: String = "Définition",
    ): AuthorEntry = (of(word, clue) as AuthorEntriesResult.Valid).entries.entries.first()

    private fun errors(result: AuthorEntriesResult): List<AuthorEntriesError> = (result as AuthorEntriesResult.Invalid).errors

    private fun problemOf(
        word: String,
        clue: String = "Définition",
    ): AuthorEntryProblem =
        (errors(of(word, clue)).single() as AuthorEntriesError.InvalidEntry)
            .also {
                assertThat(it.index).isEqualTo(0)
            }.problem

    private fun numbered(count: Int): List<AuthorEntryInput> =
        (0 until count).map {
            AuthorEntryInput("mot" + 'a'.plus(it), "indice ${'a' + it}")
        }

    @ParameterizedTest
    @CsvSource(
        "gâteau, GATEAU, ''",
        "Zoé, ZOE, ''",
        "Œil-de-bœuf, OEILDEBOEUF, '4 6'",
        "crème brûlée, CREMEBRULEE, 5",
        "kouign–amann, KOUIGNAMANN, 6",
        "l’été, LETE, ''",
        "aujourd'hui, AUJOURDHUI, ''",
        "Mamie - Jo, MAMIEJO, 5",
        "-loto-, LOTO, ''",
        "curriculum vitæ, CURRICULUMVITAE, 10",
        "os, OS, ''",
    )
    fun `a word is folded to its cells and keeps where its parts start`(
        typed: String,
        answer: String,
        separators: String,
    ) {
        val entry = entry(typed)
        assertThat(entry.answer).isEqualTo(answer)
        assertThat(entry.separators).isEqualTo(separators.split(" ").filter(String::isNotEmpty).map(String::toInt))
        assertThat(entry.word).isEqualTo(typed)
        assertThat(AuthorEntry.lettersOf(entry.word)).isEqualTo(answer)
    }

    @Test
    fun `the letters of a word do not depend on the limits of today`() {
        assertThat(AuthorEntry.lettersOf("Anniversaire de Léa")).isEqualTo("ANNIVERSAIREDELEA")
    }

    @ParameterizedTest
    @CsvSource(
        "A380, WORD_HAS_DIGIT",
        "٣amis, WORD_HAS_DIGIT",
        "R&D, WORD_HAS_UNSUPPORTED_CHARACTER",
        "Москва, WORD_HAS_UNSUPPORTED_CHARACTER",
        "'', WORD_TOO_SHORT",
        "a, WORD_TOO_SHORT",
        "' - ', WORD_TOO_SHORT",
        "electroencephale-x, WORD_TOO_LONG",
        "abcdefghijklmnop, WORD_TOO_LONG",
    )
    fun `a word that cannot be written in cells says why`(
        typed: String,
        problem: AuthorEntryProblem,
    ) {
        assertThat(problemOf(typed)).isEqualTo(problem)
    }

    @Test
    fun `a clue is trimmed, its spaces collapsed, and may fill the whole length`() {
        assertThat(entry("loto", "  Jeu \n du\u00A0 soir ").clue).isEqualTo("Jeu du soir")
        assertThat(entry("loto", "x".repeat(30)).clue).isEqualTo("x".repeat(30))
        assertThat(entry("loto", "e\u0301".repeat(30)).clue).isEqualTo("é".repeat(30))
        assertThat(entry("loto", "?").clue).isEqualTo("?")
    }

    @ParameterizedTest
    @ValueSource(strings = ["pi\u200Bège", "\u202Etevne", "cloche \uD83D\uDD14", "bip\u0007"])
    fun `a clue refuses characters that do not print`(clue: String) {
        assertThat(problemOf("loto", clue)).isEqualTo(AuthorEntryProblem.CLUE_HAS_UNSUPPORTED_CHARACTER)
    }

    @Test
    fun `a clue is neither blank nor longer than thirty characters`() {
        assertThat(problemOf("loto", " \t ")).isEqualTo(AuthorEntryProblem.CLUE_BLANK)
        assertThat(problemOf("loto", "x".repeat(31))).isEqualTo(AuthorEntryProblem.CLUE_TOO_LONG)
    }

    @Test
    fun `a grid takes from three to twelve entries, in the order given`() {
        assertThat(errors(AuthorEntries.of(numbered(2)))).containsExactly(AuthorEntriesError.TooFew(2))
        assertThat(errors(AuthorEntries.of(numbered(13)))).containsExactly(AuthorEntriesError.TooMany(13))
        assertThat(AuthorEntries.of(numbered(3))).isInstanceOf<AuthorEntriesResult.Valid>()
        val twelve = AuthorEntries.of(numbered(12)) as AuthorEntriesResult.Valid
        assertThat(twelve.entries.entries.map { it.word }).isEqualTo(numbered(12).map { it.word })
    }

    @Test
    fun `a list far too long is refused without reading its entries`() {
        val unread =
            object : AbstractList<AuthorEntryInput>() {
                override val size: Int = 2_000_000

                override fun get(index: Int): AuthorEntryInput = error("entry $index was read")
            }
        assertThat(errors(AuthorEntries.of(unread))).containsExactly(AuthorEntriesError.TooMany(2_000_000))
    }

    @Test
    fun `every error is reported at once with its line`() {
        val result = AuthorEntries.of(listOf(AuthorEntryInput("R2", ""), AuthorEntryInput("a", "Voyelle")))
        assertThat(errors(result)).containsExactly(
            AuthorEntriesError.TooFew(2),
            AuthorEntriesError.InvalidEntry(0, AuthorEntryProblem.WORD_HAS_DIGIT),
            AuthorEntriesError.InvalidEntry(0, AuthorEntryProblem.CLUE_BLANK),
            AuthorEntriesError.InvalidEntry(1, AuthorEntryProblem.WORD_TOO_SHORT),
        )
    }

    @Test
    fun `the same cells or the same clue read aloud count as a repeat`() {
        assertThat(
            errors(AuthorEntries.of(others + AuthorEntryInput("LEA", "Autre"))),
        ).containsExactly(AuthorEntriesError.DuplicateWord(2, 0))
        assertThat(errors(AuthorEntries.of(others + AuthorEntryInput("lutte", "sport du Mercredi !"))))
            .containsExactly(AuthorEntriesError.DuplicateClue(2, 1))
        val punctuation = listOf(AuthorEntryInput("loto", "?"), AuthorEntryInput("bal", "!"), AuthorEntryInput("jeu", "…"))
        assertThat(AuthorEntries.of(punctuation)).isInstanceOf<AuthorEntriesResult.Valid>()
    }

    @Test
    fun `whatever is typed gives an entry the grid can hold, or an error`() {
        val typed =
            Arb
                .list(
                    Arb.element("a", "É", "œ", "Z", "ç", "-", " ", "’", "7", "&", "\u0301", "\u2014"),
                    0..18,
                ).map { it.joinToString("") }
        runBlocking {
            checkAll(typed, Arb.string(0..40)) { word, clue ->
                when (val result = of(word, clue)) {
                    is AuthorEntriesResult.Invalid -> assertThat(result.errors).isNotEmpty()
                    is AuthorEntriesResult.Valid -> {
                        val entry = result.entries.entries.first()
                        assertThat(entry.answer.length).isIn(*(2..15).toList().toTypedArray())
                        assertThat(entry.clue.length in 1..30).isTrue()
                        assertThat(entry.answer.filterNot { it in 'A'..'Z' }).isEmpty()
                        // Word refuses separators that are out of range or out of order.
                        Word(entry.answer, listOf(WordClue(entry.clue)), separators = entry.separators)
                        // An answer typed back is the same answer.
                        assertThat(entry(entry.answer).answer).isEqualTo(entry.answer)
                        // The word kept beside the grid still names its cells.
                        assertThat(AuthorEntry.lettersOf(entry.word)).isEqualTo(entry.answer)
                    }
                }
            }
        }
    }
}
