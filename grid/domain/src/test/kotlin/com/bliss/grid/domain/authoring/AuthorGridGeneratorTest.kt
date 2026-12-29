package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.containsAtLeast
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import assertk.assertions.isInstanceOf
import assertk.assertions.isLessThan
import assertk.assertions.isNotEmpty
import com.bliss.grid.domain.generation.Clock
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.generation.WordRepository
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import com.bliss.grid.domain.validation.GridValidator
import org.junit.jupiter.api.Test

class AuthorGridGeneratorTest {
    /** Time that only passes when read, so that a slow machine changes nothing. */
    private class TickingClock(
        private val tickNs: Long,
    ) : Clock {
        var now = 0L

        override fun nanoTime(): Long = now.also { now += tickNs }

        override fun currentTimeMillis(): Long = nanoTime() / 1_000_000
    }

    private val repository = ListWordRepository(sixLetterWords)
    private val generator = AuthorGridGenerator(repository, TickingClock(0))
    private val few = entriesOf("Tarte", "Risette", "Artiste", "Satire")

    private fun built(
        entries: AuthorEntries,
        seed: Long,
    ): Grid = (generator.generate(entries, seed) as AuthorGridResult.Built).grid

    @Test
    fun `a short list fits the smallest grid, each word with the clue of its author`() {
        val grid = built(few, 1)
        assertThat(grid.width to grid.height).isEqualTo(10 to 10)
        assertThat(grid.placements.map { it.word.text to it.chosenClue.text })
            .containsAtLeast(*few.entries.map { it.answer to it.clue }.toTypedArray())
        assertThat(GridValidator().validate(grid)).isEmpty()
    }

    @Test
    fun `compounds keep the start of their parts`() {
        val grid = built(entriesOf("Tarte-Rat", "Risette", "Satire"), 1)
        assertThat(
            grid.placements
                .single { it.word.text == "TARTERAT" }
                .word.separators,
        ).isEqualTo(listOf(5))
    }

    @Test
    fun `no other form of an author's word joins it`() {
        val family =
            sixLetterWords
                .filter { it.text.length in 2..4 }
                .filterIndexed {
                    i,
                    _,
                    ->
                    i % 3 == 0
                }.map { Word(it.text, it.clues, "RACINE") }
        val words = sixLetterWords.filter { word -> family.none { it.text == word.text } && word.text != "TARTE" }
        val kin = ListWordRepository(words + family + Word("TARTE", listOf(WordClue("Sens de corpus")), "RACINE"))
        val grid = (AuthorGridGenerator(kin, TickingClock(0)).generate(few, 1) as AuthorGridResult.Built).grid
        assertThat(grid.placements.filter { it.word.lemma == "RACINE" }.map { it.word.text }).isEqualTo(listOf("TARTE"))
    }

    @Test
    fun `the same seed gives the same grid, another seed another one`() {
        val placements = built(few, 7).placements
        assertThat(built(few, 7).placements).isEqualTo(placements)
        assertThat(built(few, 8).placements == placements).isEqualTo(false)
    }

    @Test
    fun `a word too long for the smallest size goes to the next one`() {
        val grid = built(entriesOf("Artistesetr", "Risette", "Satire"), 1)
        assertThat(grid.width to grid.height).isEqualTo(12 to 12)
    }

    @Test
    fun `a list with too many letters loses enough words, even when no time is left to try`() {
        val entries = entriesOf(*Array(12) { "RESTAIT".repeat(2).drop(it % 2).take(12) + "ARSTEI"[it / 2] })
        for (budgetMs in listOf(0L, 20_000L)) {
            val result = AuthorGridGenerator(repository, TickingClock(20_000_000)).generate(entries, 1, budgetMs)
            val leftOut = (result as AuthorGridResult.DoesNotFit).leftOut
            // Twelve words of thirteen letters: at most seven of them stay under the letters of the widest grid.
            assertThat(leftOut.size).isGreaterThan(4)
            assertThat(entries.entries.filter { it in leftOut }).isEqualTo(leftOut)
        }
    }

    @Test
    fun `words foreign to the lexicon are left out, not the grid's rules`() {
        val result = AuthorGridGenerator(repository, TickingClock(20_000_000)).generate(entriesOf("Wwwwww", "Risette", "Satire"), 1)
        assertThat((result as AuthorGridResult.DoesNotFit).leftOut).isNotEmpty()
    }

    @Test
    fun `out of time, it still names words and stops at the budget`() {
        val clock = TickingClock(tickNs = 100_000_000)
        val result = AuthorGridGenerator(repository, clock).generate(entriesOf("Wwwwww", "Risette", "Satire"), 1, budgetMs = 2_000)
        assertThat((result as AuthorGridResult.DoesNotFit).leftOut).isNotEmpty()
        assertThat(clock.now).isLessThan(2_600_000_000)
    }

    @Test
    fun `clue cells the grid can do without go`() {
        val grid = built(few, seed = 1)
        val letters =
            grid.placements
                .flatMap { it.letterPositions() }
                .map { it.first }
                .toSet()
        // The first fill has 23 of them.
        assertThat(grid.width * grid.height - letters.size).isLessThan(19)
    }

    @Test
    fun `improving a grid stops at the budget too`() {
        val clock = TickingClock(tickNs = 3_000_000)
        val result = AuthorGridGenerator(repository, clock).generate(few, 1, budgetMs = 2_000)
        assertThat(result).isInstanceOf(AuthorGridResult.Built::class)
        assertThat(clock.now).isLessThan(2_000_000_000)
    }

    @Test
    fun `a new revision of the words is taken into account`() {
        var revision = 0
        var words: WordRepository = ListWordRepository(emptyList())
        val changing =
            object : WordRepository {
                override fun findByLength(length: Int): List<Word> = words.findByLength(length)

                override fun findByLengthAndPattern(
                    length: Int,
                    pattern: Map<Int, Char>,
                ): List<Word> = words.findByLengthAndPattern(length, pattern)

                override fun containsLemma(text: String): Boolean = words.containsLemma(text)

                override fun revision(): Int = revision
            }
        val generator = AuthorGridGenerator(changing, TickingClock(20_000_000))
        assertThat(generator.generate(few, 1, budgetMs = 2_000)).isInstanceOf<AuthorGridResult.DoesNotFit>()
        words = repository
        revision++
        assertThat(generator.generate(few, 1, budgetMs = 2_000_000)).isInstanceOf<AuthorGridResult.Built>()
    }
}
