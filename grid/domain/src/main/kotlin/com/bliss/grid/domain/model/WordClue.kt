package com.bliss.grid.domain.model

import java.text.Normalizer

/**
 * One candidate clue for a [Word]. A word may carry several `WordClue`s
 * — typically one from the LoRA pipeline (theme = null) plus one or
 * more from themed overlay files (theme = the overlay's category).
 *
 * The clue actually shown for a placed word is chosen by the grid
 * filler at placement time, prioritising clues whose theme respects
 * the per-grid theme caps. See `SkeletonFiller.pickClue`.
 *
 * Distinct from [Clue] (which represents an *already placed* clue at
 * a specific grid position with a direction); `WordClue` is the
 * candidate-text-with-theme record at the corpus layer.
 */
data class WordClue(
    val text: String,
    val theme: String? = null,
    /** Kind of answer the clue asks for (Greek letter, chemical symbol, river…); one grid never asks for two of a kind (ADR-0031). */
    val genre: String? = null,
) {
    /** The clue as a reader hears it: case, accents, punctuation and plurals dropped, so one grid never asks the same thing twice. */
    val readingKey: String by lazy(LazyThreadSafetyMode.PUBLICATION) {
        Normalizer
            .normalize(text.lowercase(), Normalizer.Form.NFD)
            .replace(COMBINING_MARKS, "")
            .split(NOT_A_WORD)
            .filter { it.isNotEmpty() }
            .joinToString(" ") { if (it.length > SHORTEST_PLURAL) it.trimEnd('s', 'x') else it }
    }
}

private const val SHORTEST_PLURAL = 3
private val COMBINING_MARKS = Regex("\\p{M}+")
private val NOT_A_WORD = Regex("[^\\p{L}\\p{N}]+")

// Intentionally no `text isNotBlank` check: prior Word.definition was
// unchecked, and several tests pass empty fixtures where the clue text
// is irrelevant to the assertion. Production code that loads from CSV
// drops blank-clue rows in `CsvWordRepository.toWordWithFreq`, so the
// runtime never sees them.
