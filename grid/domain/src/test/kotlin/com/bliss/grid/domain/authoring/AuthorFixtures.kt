package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue

internal fun entriesOf(vararg words: String): AuthorEntries =
    (AuthorEntries.of(words.map { AuthorEntryInput(it, "Indice de $it") }) as AuthorEntriesResult.Valid).entries

/** A word written in capitals is known to the lexicon, one with a leading `?` is not. */
internal fun authorWord(
    text: String,
    clue: String = "Indice",
): AuthorWord {
    val answer = text.removePrefix("?")
    val entry = AuthorEntries.of(listOf(answer to clue, "un" to "Premier", "deux" to "Second").map { (w, c) -> AuthorEntryInput(w, c) })
    return AuthorWord(
        (entry as AuthorEntriesResult.Valid).entries.entries.first(),
        Word(answer, listOf(WordClue(clue))),
        known =
            answer == text,
    )
}

/** Clue cells as `#`, letters as themselves, the rest as `.`. */
internal fun AuthorBoard.drawn(): List<String> =
    (0 until height).map { r -> (0 until width).joinToString("") { c -> (r * width + c).let { if (black[it]) "#" else "${letters[it]}" } } }
