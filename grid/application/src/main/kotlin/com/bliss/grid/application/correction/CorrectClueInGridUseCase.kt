package com.bliss.grid.application.correction

import com.bliss.grid.domain.correction.ClueCorrection
import java.util.UUID

/** Corrects the clue of one word that the caller does not know, named by a grid that shows the clue (ADR-0108). */
class CorrectClueInGridUseCase(
    private val clueWords: FindClueWordUseCase,
    private val recordCorrection: RecordCorrectionUseCase,
    private val preview: CorrectionPreviewQuery,
) {
    sealed interface Result<out T> {
        data class Done<T>(
            val value: T,
        ) : Result<T>

        data class Refused(
            val reason: ClueWord.Unknown,
        ) : Result<Nothing>
    }

    fun record(
        puzzleId: UUID,
        oldClueText: String,
        newClueText: String,
        createdBy: UUID,
    ): Result<RecordCorrectionUseCase.Result> =
        forWordOf(puzzleId, oldClueText) { found ->
            val correction =
                ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = oldClueText, wordText = found.word, newClueText = newClueText)
            recordCorrection.execute(correction, createdBy)
        }

    fun preview(
        puzzleId: UUID,
        oldClueText: String,
    ): Result<CorrectionPreview> =
        forWordOf(puzzleId, oldClueText) { found ->
            // Grids still waiting for an earlier correction hold the stored text, and will be corrected too.
            val counts = setOf(oldClueText, found.storedText).map { preview.preview(it, found.word) }
            CorrectionPreview(counts.sumOf { it.affectedDailies }, counts.sumOf { it.affectedSolo })
        }

    private fun <T> forWordOf(
        puzzleId: UUID,
        clueText: String,
        act: (ClueWord.Found) -> T,
    ): Result<T> =
        when (val word = clueWords.current(puzzleId, clueText)) {
            is ClueWord.Found -> Result.Done(act(word))
            is ClueWord.Unknown -> Result.Refused(word)
        }
}
