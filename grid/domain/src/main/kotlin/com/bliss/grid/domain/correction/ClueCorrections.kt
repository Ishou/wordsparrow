package com.bliss.grid.domain.correction

import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordClue

/** An ordered history of corrections (oldest first), indexed so a whole corpus can be corrected in one pass (ADR-0108). */
class ClueCorrections(
    corrections: List<ClueCorrection>,
) {
    private data class Step(
        val rank: Int,
        val correction: ClueCorrection,
    )

    private val stepsByClue: Map<String, List<Step>>
    private val blockedWords: Set<String>

    init {
        val steps = HashMap<String, MutableList<Step>>()
        val blocked = HashSet<String>()
        corrections.forEachIndexed { rank, correction ->
            if (correction.kind == ClueCorrection.Kind.BLOCKLIST_WORD) {
                correction.wordText?.let { blocked += it.uppercase() }
            } else {
                correction.oldClueText?.let { steps.getOrPut(it) { mutableListOf() } += Step(rank, correction) }
            }
        }
        stepsByClue = steps
        blockedWords = blocked
    }

    /** [word] with every correction applied, or null when it is blocklisted or left without a clue. */
    fun applyTo(word: Word): Word? {
        if (word.text in blockedWords) return null
        if (word.clues.none { it.text in stepsByClue }) return word
        val clues = word.clues.mapNotNull { correct(it, word.text) }.distinctBy { it.text }
        if (clues.isEmpty()) return null
        if (clues == word.clues) return word
        return Word(text = word.text, clues = clues, lemma = word.lemma, separators = word.separators, pos = word.pos)
    }

    /** What [clueText] of [word] reads today, or null when it is forbidden. */
    fun currentText(
        clueText: String,
        word: String,
    ): String? = correct(WordClue(clueText), word)?.text

    // Only newer corrections may follow the one just applied, so a replace and its reversal end on the latest and never loop.
    private fun correct(
        clue: WordClue,
        word: String,
    ): WordClue? {
        var text = clue.text
        var rank = -1
        while (true) {
            val step = newestFor(text, word, after = rank) ?: return if (text == clue.text) clue else clue.copy(text = text)
            if (step.correction.kind == ClueCorrection.Kind.FORBID_CLUE) return null
            text = step.correction.newClueText ?: return clue.copy(text = text)
            rank = step.rank
        }
    }

    private fun newestFor(
        clueText: String,
        word: String,
        after: Int,
    ): Step? =
        stepsByClue[clueText]?.lastOrNull {
            it.rank > after && (it.correction.wordText == null || it.correction.wordText.uppercase() == word)
        }
}
