package com.bliss.grid.application.correction

import com.bliss.grid.domain.correction.ClueCorrection
import java.util.UUID

/** Reverses the correction applied for a reopened report (ADR-0116); returns the reversed kind, or null when none matched. */
class ReverseCorrectionUseCase(
    private val corrections: CorrectionRepository,
    private val clueWords: FindClueWordUseCase,
) {
    fun execute(
        oldClueText: String,
        wordText: String?,
        reversedBy: UUID,
        puzzleId: UUID? = null,
    ): ClueCorrection.Kind? {
        val word = wordText ?: puzzleId?.let { clueWords.everHad(it, oldClueText) ?: return null }
        return corrections.reverseGuarded(oldClueText, word, reversedBy) { match ->
            // Compensating replace(new -> old) backfills grids back; forbid/blocklist just lift the overlay restriction (ADR-0116).
            if (match.kind == ClueCorrection.Kind.REPLACE) {
                ClueCorrection(
                    kind = ClueCorrection.Kind.REPLACE,
                    oldClueText = match.newClueText,
                    newClueText = match.oldClueText,
                    wordText = match.wordText,
                )
            } else {
                null
            }
        }
    }
}
