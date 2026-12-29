package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.Lexicon
import kotlin.math.log10

// About 10 MB at most for one grid, on a heap shared with every reader.
private const val MAX_CACHED = 8_000

/** What the lexicon offers for a pattern such as `..E.R`: how many words, and which letters at each place. Not thread-safe. */
internal class PatternCandidates(
    private val lexicon: Lexicon,
) {
    class Candidates(
        val logCount: Double,
        /** For each place, the share of the candidates holding each letter of the alphabet there. */
        val shares: Array<FloatArray>,
    )

    private val cache = HashMap<String, Candidates?>()

    /** Null when no word matches. */
    fun of(pattern: String): Candidates? {
        cache[pattern]?.let { return it }
        if (pattern in cache) return null
        if (cache.size >= MAX_CACHED) cache.clear()
        return search(pattern).also { cache[pattern] = it }
    }

    private fun search(pattern: String): Candidates? {
        val length = pattern.length
        if (lexicon.count(length) == 0) return null
        val mask = lexicon.maskWithoutLongConjugations(length)
        for ((place, letter) in pattern.withIndex()) {
            if (letter != AuthorBoard.NO_LETTER) lexicon.filterByLetterInPlace(length, place, letter, mask)
        }
        val count = lexicon.popcount(mask)
        if (count == 0) return null
        val shares = Array(length) { FloatArray(Lexicon.LETTER_COUNT) }
        for (index in lexicon.iterIndices(mask)) {
            val text = lexicon.wordAt(length, index).text
            for (place in 0 until length) shares[place][text[place] - 'A'] += 1f / count
        }
        return Candidates(log10(count.toDouble()), shares)
    }
}
