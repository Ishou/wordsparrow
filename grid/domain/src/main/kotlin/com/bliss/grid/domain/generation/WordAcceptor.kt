package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue
import kotlin.random.Random

/**
 * Bridges the bitmask CSP solver's per-grid mutable state (used words,
 * used lemmas, theme counts) to the immutable [Lexicon].
 *
 * The bitmask domains are keyed only on letter constraints — theme caps
 * and clue cooldown are evaluated lazily at assignment time. A word may
 * survive every letter constraint AND still be rejected here because
 * its only usable clue is on cooldown or its theme would exceed the
 * per-grid cap.
 *
 * Single-use per [BitmaskCsp] search invocation; lives on the stack.
 */
internal class WordAcceptor(
    private val themeLimits: Map<String, Int>,
    private val cooldownPolicy: ClueCooldownPolicy,
    private val surfaceLemmas: SurfaceLemmas = SurfaceLemmas.Inert,
    private val maxPlurals: Int = Int.MAX_VALUE,
    private val pluralsLast: Boolean = false,
) {
    private val usedWords: HashSet<String> = HashSet()

    // Multiset: a shared lemma from another surface must not unblock on the first removal.
    private val usedLemmas: HashMap<String, Int> = HashMap()
    private val themeUsed: HashMap<String, Int> = HashMap()
    private val usedClues: HashSet<String> = HashSet()
    private val usedGenres: HashSet<String> = HashSet()
    private var plurals = 0

    val themeUsedView: Map<String, Int> get() = themeUsed

    /**
     * True iff this [word] is structurally available for placement:
     *  - its surface form is not already placed;
     *  - its lemma is not already placed;
     *  - it is not one plural too many;
     *  - at least one of its clues has theme within the live cap, is
     *    not on cooldown, is not already in the grid and asks for a genre
     *    of answer the grid does not have yet;
     *  - that clue is [settled] by the crossings of the slot.
     */
    fun accepts(
        word: Word,
        settled: (WordClue) -> Boolean = { true },
    ): Boolean {
        if (word.text in usedWords) return false
        if (lemmasOf(word).any { it in usedLemmas }) return false
        if (plurals >= maxPlurals && word.isPlural()) return false
        return word.clues.any { isUsable(word, it) && settled(it) }
    }

    fun isLatePlural(word: Word): Boolean = pluralsLast && word.isPlural()

    fun isRecentAnswer(word: Word): Boolean = cooldownPolicy.isRecentAnswer(word.text)

    /**
     * Pick a usable clue for [word] (theme-fitting, not on cooldown, not in the grid, [settled]): the one shown
     * longest ago among playful and non-themed clues, other themes only for want of these (ADR-0123).
     * Returns null if no usable clue exists (caller skips the word).
     */
    fun pickClue(
        word: Word,
        random: Random,
        settled: (WordClue) -> Boolean = { true },
    ): WordClue? {
        val usable = word.clues.filter { isUsable(word, it) && settled(it) }
        if (usable.isEmpty()) return null
        val open = usable.filter { it.theme == null || it.theme == Themes.PLAYFUL }.ifEmpty { usable }
        val pool = cooldownPolicy.daysSinceShown?.let { longestUnseen(word, open, it) } ?: open
        // Shorter of two draws: paper clues are terse, and variety survives (ADR-0123).
        return minOf(pool.random(random), pool.random(random), compareBy { it.text.length })
    }

    private fun longestUnseen(
        word: Word,
        clues: List<WordClue>,
        daysSinceShown: Map<ClueId, Long>,
    ): List<WordClue> {
        val rested = clues.groupBy { daysSinceShown[ClueId(word.text, it.text)] ?: Long.MAX_VALUE }.maxBy { it.key }.value
        return rested.filter { it.theme == Themes.PLAYFUL }.ifEmpty { rested }
    }

    /**
     * Record [word] as placed with [chosenClue]. Caller must invoke
     * [removePlacement] (with the same arguments) on rollback.
     */
    fun recordPlacement(
        word: Word,
        chosenClue: WordClue,
    ) {
        usedWords += word.text
        if (word.isPlural()) plurals++
        if (chosenClue.readingKey.isNotEmpty()) usedClues += chosenClue.readingKey
        chosenClue.genre?.let { usedGenres += it }
        for (lemma in lemmasOf(word)) {
            usedLemmas[lemma] = (usedLemmas[lemma] ?: 0) + 1
        }
        for (theme in themesOf(word, chosenClue)) {
            themeUsed[theme] = (themeUsed[theme] ?: 0) + 1
        }
    }

    /** Invert a previous [recordPlacement]. */
    fun removePlacement(
        word: Word,
        chosenClue: WordClue,
    ) {
        usedWords -= word.text
        if (word.isPlural()) plurals--
        usedClues -= chosenClue.readingKey
        chosenClue.genre?.let { usedGenres -= it }
        for (lemma in lemmasOf(word)) {
            val prev = usedLemmas.getValue(lemma)
            if (prev <= 1) usedLemmas.remove(lemma) else usedLemmas[lemma] = prev - 1
        }
        for (theme in themesOf(word, chosenClue)) {
            val prev = themeUsed.getValue(theme)
            if (prev <= 1) themeUsed.remove(theme) else themeUsed[theme] = prev - 1
        }
    }

    // The surface's own lemma plus every other lemma the corpus records for it (dropped by the loader merge).
    private fun lemmasOf(word: Word): Set<String> = surfaceLemmas.lemmasOf(word.text) + word.lemma

    private fun isUsable(
        word: Word,
        clue: WordClue,
    ): Boolean =
        themesOf(word, clue).all(::themeAllowed) &&
            !cooldownPolicy.isOnCooldown(ClueId(word.text, clue.text)) &&
            clue.readingKey !in usedClues &&
            (clue.genre == null || clue.genre !in usedGenres)

    // A rare or obscure word stays so under a playful clue (ADR-0127), and an obscure one is rare too (ADR-0137).
    private fun themesOf(
        word: Word,
        clue: WordClue,
    ): Set<String> {
        val obscure = word.isOnly(Themes.OBSCURE)
        return setOfNotNull(
            clue.theme,
            Themes.OBSCURE.takeIf { obscure },
            Themes.RARE.takeIf { obscure || clue.theme == Themes.OBSCURE || word.isOnly(Themes.RARE) },
        )
    }

    private fun Word.isOnly(theme: String): Boolean = clues.any { it.theme == theme } && clues.none { it.theme == null }

    private fun themeAllowed(theme: String): Boolean {
        val cap = themeLimits[theme] ?: return true
        return (themeUsed[theme] ?: 0) < cap
    }
}
