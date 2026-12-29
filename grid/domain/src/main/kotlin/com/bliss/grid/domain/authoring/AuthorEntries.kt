package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.model.WordClue

/** The words of one author's grid: enough of them, no word and no clue twice (ADR-0132). */
class AuthorEntries private constructor(
    val entries: List<AuthorEntry>,
) {
    companion object {
        const val MIN_ENTRIES: Int = 3
        const val MAX_ENTRIES: Int = 12

        fun of(inputs: List<AuthorEntryInput>): AuthorEntriesResult {
            if (inputs.size > MAX_ENTRIES) return AuthorEntriesResult.Invalid(listOf(AuthorEntriesError.TooMany(inputs.size)))
            val parsed = inputs.map(AuthorEntry::parse)
            val errors =
                listOfNotNull(AuthorEntriesError.TooFew(inputs.size).takeIf { inputs.size < MIN_ENTRIES }) +
                    parsed.flatMapIndexed { index, line -> line.problems.map { AuthorEntriesError.InvalidEntry(index, it) } } +
                    repeats(parsed.map { it.entry?.answer }, AuthorEntriesError::DuplicateWord) +
                    repeats(parsed.map { it.entry?.let(::clueAsRead) }, AuthorEntriesError::DuplicateClue)
            if (errors.isNotEmpty()) return AuthorEntriesResult.Invalid(errors)
            return AuthorEntriesResult.Valid(AuthorEntries(parsed.mapNotNull { it.entry }))
        }

        private fun repeats(
            keys: List<String?>,
            error: (index: Int, firstIndex: Int) -> AuthorEntriesError,
        ): List<AuthorEntriesError> =
            keys.mapIndexedNotNull { index, key ->
                val first = keys.indexOf(key)
                if (key == null || first == index) null else error(index, first)
            }

        // A clue made of punctuation alone reads as nothing, so it is compared as written.
        private fun clueAsRead(entry: AuthorEntry): String = WordClue(entry.clue).readingKey.ifEmpty { entry.clue }
    }
}

sealed interface AuthorEntriesResult {
    data class Valid(
        val entries: AuthorEntries,
    ) : AuthorEntriesResult

    /** Everything wrong at once, so the author corrects it in one go; never empty. A list too long is not read further. */
    data class Invalid(
        val errors: List<AuthorEntriesError>,
    ) : AuthorEntriesResult
}

/** Indexes are those of the submitted list. */
sealed interface AuthorEntriesError {
    data class TooFew(
        val count: Int,
    ) : AuthorEntriesError

    data class TooMany(
        val count: Int,
    ) : AuthorEntriesError

    data class InvalidEntry(
        val index: Int,
        val problem: AuthorEntryProblem,
    ) : AuthorEntriesError

    data class DuplicateWord(
        val index: Int,
        val firstIndex: Int,
    ) : AuthorEntriesError

    data class DuplicateClue(
        val index: Int,
        val firstIndex: Int,
    ) : AuthorEntriesError
}
