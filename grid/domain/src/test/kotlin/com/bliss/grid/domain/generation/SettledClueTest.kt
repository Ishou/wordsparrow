package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import org.junit.jupiter.api.Test
import kotlin.random.Random

class SettledClueTest {
    private fun settled(
        answer: Word,
        other: Word,
        vararg crossed: Int,
    ): Boolean = Lexicon(ListWordRepository(listOf(answer, other))).isSettled(answer, answer.clues.first(), crossed.toList())

    private fun sister(
        text: String,
        vararg more: String,
    ) = Word(text, (listOf("Même sens") + more).map { WordClue(it) })

    @Test
    fun `a clue two words share is settled only by a crossing where they differ`() {
        for ((answer, other, apart) in listOf(
            Triple("ESSAIE", "ESSAYE", 4),
            Triple("MONTA", "MONTE", 4),
            Triple("BRANCHEE", "BRANCHES", 7),
            Triple("CM", "MM", 0),
        )) {
            val everywhereElse = answer.indices.filter { it != apart }.toIntArray()
            assertThat(settled(sister(answer), sister(other), *everywhereElse), answer).isFalse()
            assertThat(settled(sister(answer), sister(other), apart), answer).isTrue()
        }
    }

    @Test
    fun `a clue is compared by how it reads, among all the clues of the other word`() {
        val answer = Word("CM", "Petite unité")
        assertThat(settled(answer, sister("MM", "PETITES unités !"), 1)).isFalse()
        assertThat(settled(answer, sister("MM", "Petite mesure"), 1)).isTrue()
    }

    @Test
    fun `another length, the same answer or an empty clue raise no doubt`() {
        assertThat(settled(sister("CM"), sister("CMS"))).isTrue()
        assertThat(settled(sister("ACRE"), sister("ACRE", "Autre sens"))).isTrue()
        assertThat(settled(Word("CM", ""), Word("MM", ""))).isTrue()
    }

    @Test
    fun `a hyphen drawn in the grid tells two words apart`() {
        assertThat(settled(Word.fromSurface("MI-TEMPS", "Même sens"), sister("MITEMPO"))).isTrue()
        assertThat(settled(Word.fromSurface("MI-TEMPS", "Même sens"), Word.fromSurface("MI-TEMPO", "Même sens"))).isFalse()
    }

    @Test
    fun `a filled grid never shows a clue that its crossings leave open`() {
        // Every slot of four letters keeps its first letter to itself; those of three letters are crossed everywhere.
        val cells = GridLayout(listOf("#.#.", "....", "#...", "....")).toCells()
        val triples = LETTERS.flatMap { a -> LETTERS.flatMap { b -> LETTERS.map { c -> "$a$b$c" } } }
        val texts = triples + LETTERS.flatMap { a -> triples.map { "$a$it" } }
        // "Sens de" goes to all the words that differ by their first letter.
        val words = texts.map { Word(it, listOf(WordClue("Sens de ${it.drop(1)}"), WordClue("Seul $it"))) }
        val generator = GridGenerator(ListWordRepository(words))
        val shared =
            (0 until 20).flatMap { seed ->
                checkNotNull(generator.fillLayout(cells, minLen = 2, random = Random(seed)))
                    .placements
                    .filter { it.chosenClue.text.startsWith("Sens") }
                    .map { it.word.text.length }
            }
        assertThat(shared.toSet()).isEqualTo(setOf(3))
    }

    private companion object {
        const val LETTERS = "AEST"
    }
}
