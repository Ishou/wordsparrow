package com.bliss.grid.domain.authoring

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.ListWordRepository
import com.bliss.grid.domain.generation.SurfaceLemmas
import com.bliss.grid.domain.generation.SystemClock
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.validation.GridValidator
import org.junit.jupiter.api.Test
import kotlin.random.Random

class AuthorGridFillerTest {
    private val words = listOf("TARTE", "RISETTE", "?XYLO").map { authorWord(it, "Sens de $it") }

    private fun fill(
        lexicon: Lexicon,
        words: List<AuthorWord> = this.words,
        seed: Int = 1,
        deadlineNs: Long = Long.MAX_VALUE,
    ): Grid? {
        val random = Random(seed)
        val board =
            generateSequence { AuthorBoard(9, 9, LetterFragments(lexicon), random) }
                .filter { it.placeAll(words) }
                .first { LayoutAnnealer(it, LayoutCost(it, PatternCandidates(lexicon)), random) { false }.improve(8_000, 6.0, 0.24) }
        return AuthorGridFiller(lexicon, SurfaceLemmas.Inert, ClueCooldownPolicy.Inert, SystemClock, deadlineNs).fill(board, random, 6)
    }

    @Test
    fun `the fill keeps the author's words and clues, known to the corpus or not`() {
        val corpus = Word("RISETTE", "Sens de corpus")
        val grid = checkNotNull(fill(Lexicon(ListWordRepository(sixLetterWords + yWords + corpus))))
        for (word in words) {
            val placed = grid.placements.filter { it.word.text == word.word.text }
            assertThat(placed.map { it.chosenClue.text }).isEqualTo(listOf(word.entry.clue))
        }
        assertThat(GridValidator().validate(grid)).isEmpty()
    }

    @Test
    fun `an author's clue stands even where the crossings leave another word open`() {
        val sisters =
            words.map { it.word }.flatMap { word ->
                word.text.indices.map { Word(word.text.replaceRange(it, it + 1, "Z"), word.clues) }
            }
        val grid = checkNotNull(fill(Lexicon(ListWordRepository(sixLetterWords + yWords + sisters))))
        for (word in words) {
            val placed = grid.placements.filter { it.chosenClue.text == word.entry.clue }
            assertThat(placed.map { it.word.text }).isEqualTo(listOf(word.word.text))
        }
    }

    @Test
    fun `no other slot takes an author's word or clue`() {
        // Short words come back often: over these seeds, nearly one grid in four would repeat one of them.
        val (shorter, short) = listOf(2, 3).map { length -> sixLetterWords.filter { it.text.length == length }.take(3) }
        val words = short.zip(shorter) { word, other -> authorWord(word.text, other.clues.first().text) }
        val lexicon = Lexicon(ListWordRepository(sixLetterWords))
        for (seed in 1..30) {
            val grid = checkNotNull(fill(lexicon, words, seed))
            assertThat(
                grid.placements
                    .groupBy { it.word.text }
                    .filterValues { it.size > 1 }
                    .keys,
            ).isEmpty()
            assertThat(
                grid.placements
                    .groupBy { it.chosenClue.readingKey }
                    .filterValues { it.size > 1 }
                    .keys,
            ).isEmpty()
        }
    }

    @Test
    fun `no time, no grid`() {
        val lexicon = Lexicon(ListWordRepository(sixLetterWords + yWords))
        assertThat(fill(lexicon)).isNotNull()
        assertThat(fill(lexicon, deadlineNs = SystemClock.nanoTime() - 1)).isNull()
    }

    private companion object {
        /** Words that can cross the X, Y, L and O of the author. */
        val yWords: List<Word> by lazy {
            val random = Random(8)
            (2..9)
                .flatMap { length ->
                    List(800) {
                        CharArray(
                            length,
                        ) { "AEIRST".random(random) }.also { it[random.nextInt(length)] = "XYLO".random(random) }.concatToString()
                    }.distinct()
                }.map { Word(it, "Sens de $it") }
        }
    }
}
