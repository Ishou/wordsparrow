package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Word

interface WordRepository {
    fun findByLength(length: Int): List<Word>

    fun findByLengthAndPattern(
        length: Int,
        pattern: Map<Int, Char>,
    ): List<Word>

    /**
     * The corpus word whose folded surface equals [text] exactly (already
     * folded, e.g. `ESSE`), or null when no such word exists. Production
     * adapters with a text index should override with an O(1) lookup.
     */
    fun findByText(text: String): Word? = findByLength(text.length).firstOrNull { it.text == text }

    /**
     * Count of words at the given [length]. Used by the slot planner's
     * corpus-aware length policy to avoid materialising slots whose corpus is
     * too sparse to fill. Default implementation is O(corpus); production
     * adapters with a length index should override with an O(1) lookup.
     */
    fun countByLength(length: Int): Int = findByLength(length).size

    /**
     * Set of distinct letters that appear at [position] in any word of [length].
     * Used by the integrated search's forward-check for O(1) dead-end detection:
     * if a known crossing letter isn't in this set, the slot cannot be filled.
     *
     * Default implementation scans the length bucket; production adapters with
     * a position-letter index should override with an O(1) lookup.
     */
    fun lettersAtPosition(
        length: Int,
        position: Int,
    ): Set<Char> {
        val words = findByLength(length)
        if (words.isEmpty()) return emptySet()
        val out = HashSet<Char>(26)
        for (w in words) {
            if (position in 0 until w.text.length) out += w.text[position]
        }
        return out
    }

    /**
     * Whether the supplied text is a known lemma in the corpus. Implementations
     * MUST normalize accents/case before lookup (the user-facing layer accepts
     * raw French input like "forêt" or "FORÊT"); a match against either the
     * folded surface form or the folded lemma counts as a hit. Used by the
     * hint endpoint to verify a player's candidate word without leaking the
     * canonical solution.
     */
    fun containsLemma(text: String): Boolean

    /** Changes whenever the words or clues served change, so a cached index knows to rebuild. */
    fun revision(): Int = 0

    /** Per-surface folded-lemma set recovered from the loader's merge (ADR-0100); defaults to [SurfaceLemmas.Inert]. */
    fun surfaceLemmas(): SurfaceLemmas = SurfaceLemmas.Inert

    /** Folded surfaces a player may well not find without help from the crossings (ADR-0137). */
    fun hardWords(): Set<String> = emptySet()
}
