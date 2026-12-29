package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.model.HyphenSurface
import com.bliss.grid.domain.model.foldToGridText
import java.text.Normalizer

/** One word and its clue, exactly as the author typed them. */
data class AuthorEntryInput(
    val word: String,
    val clue: String,
)

enum class AuthorEntryProblem {
    WORD_HAS_DIGIT,
    WORD_HAS_UNSUPPORTED_CHARACTER,
    WORD_TOO_SHORT,
    WORD_TOO_LONG,
    CLUE_BLANK,
    CLUE_TOO_LONG,
    CLUE_HAS_UNSUPPORTED_CHARACTER,
}

/** A word an author wants in their grid, ready for its cells (ADR-0132). */
class AuthorEntry private constructor(
    /** As typed, for messages. */
    val word: String,
    /** The letters of the cells, A to Z. */
    val answer: String,
    /** Offsets in [answer] where a new part of a compound starts. */
    val separators: List<Int>,
    val clue: String,
) {
    override fun equals(other: Any?): Boolean =
        other is AuthorEntry && word == other.word && answer == other.answer && separators == other.separators && clue == other.clue

    override fun hashCode(): Int = listOf(word, answer, separators, clue).hashCode()

    override fun toString(): String = "AuthorEntry($word -> $answer)"

    /** Exactly one of the two is empty: an entry, or everything wrong with it. */
    internal class Parsed(
        val entry: AuthorEntry?,
        val problems: List<AuthorEntryProblem>,
    )

    companion object {
        const val MIN_LETTERS: Int = 2
        const val MAX_LETTERS: Int = 15
        const val MAX_CLUE_LENGTH: Int = 30

        /** The letters [word] takes in the cells, whatever the limits on length were when it was accepted. */
        fun lettersOf(word: String): String = surfaceOf(tidy(word)).replace("-", "")

        internal fun parse(input: AuthorEntryInput): Parsed {
            val word = tidy(input.word)
            val clue = tidy(input.clue)
            val surface = surfaceOf(word)
            val problems = listOfNotNull(problemOfWord(surface), problemOfClue(clue))
            if (problems.isNotEmpty()) return Parsed(null, problems)
            val (answer, separators) = checkNotNull(HyphenSurface.split(surface)) { "a valid surface always splits" }
            return Parsed(AuthorEntry(word, answer, separators, clue), emptyList())
        }

        // Composed form, so that an accent typed as its own character does not count as one more.
        private fun tidy(text: String): String = Normalizer.normalize(text, Normalizer.Form.NFC).replace(SPACES, " ").trim()

        /** Folded letters with one hyphen between the parts of a compound; an apostrophe leaves no trace. */
        private fun surfaceOf(word: String): String = foldToGridText(word).replace(APOSTROPHES, "").replace(PART_BREAKS, "-").trim('-')

        private fun problemOfWord(surface: String): AuthorEntryProblem? {
            val characters = surface.filterNot { it == '-' }
            return when {
                characters.any(Char::isDigit) -> AuthorEntryProblem.WORD_HAS_DIGIT
                characters.any { it !in 'A'..'Z' } -> AuthorEntryProblem.WORD_HAS_UNSUPPORTED_CHARACTER
                characters.length < MIN_LETTERS -> AuthorEntryProblem.WORD_TOO_SHORT
                characters.length > MAX_LETTERS -> AuthorEntryProblem.WORD_TOO_LONG
                else -> null
            }
        }

        private fun problemOfClue(clue: String): AuthorEntryProblem? =
            when {
                clue.isEmpty() -> AuthorEntryProblem.CLUE_BLANK
                clue.any { it.category in UNPRINTABLE } -> AuthorEntryProblem.CLUE_HAS_UNSUPPORTED_CHARACTER
                clue.length > MAX_CLUE_LENGTH -> AuthorEntryProblem.CLUE_TOO_LONG
                else -> null
            }

        private val SPACES = Regex("[\\s\\p{Z}]+")
        private val APOSTROPHES = Regex("['\u2019\u2018\u02BC`\u00B4]")
        private val PART_BREAKS = Regex("[ \\-\u2010-\u2014\u2212]+")

        // Invisible and direction-changing characters could disguise a clue; surrogates are emoji, which the clue font lacks.
        private val UNPRINTABLE =
            setOf(CharCategory.CONTROL, CharCategory.FORMAT, CharCategory.SURROGATE, CharCategory.PRIVATE_USE, CharCategory.UNASSIGNED)
    }
}
