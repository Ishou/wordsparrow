package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import kotlin.random.Random

internal fun entriesOf(vararg words: String): AuthorEntries =
    (AuthorEntries.of(words.map { AuthorEntryInput(it, "Indice de $it") }) as AuthorEntriesResult.Valid).entries

/** A leading `?` makes a word the lexicon lacks. */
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

/** Made-up words over six letters, dense enough to fill a grid; each asks a clue of its own. */
internal val sixLetterWords: List<Word> by lazy {
    val random = Random(5)

    fun texts(length: Int) = List(if (length > 4) 3_000 else 500) { String(CharArray(length) { "AEIRST".random(random) }) }.distinct()
    (2..12).flatMap(::texts).map { Word(it, "Sens de $it") }
}

/** Clue cells as `#`, letters as themselves, the rest as `.`. */
internal fun AuthorBoard.drawn(): List<String> =
    (0 until height).map { r -> (0 until width).joinToString("") { c -> (r * width + c).let { if (black[it]) "#" else "${letters[it]}" } } }
