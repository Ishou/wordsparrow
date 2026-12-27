package com.bliss.grid.application.puzzle

import java.util.UUID

/** Client-facing word confirmation, only for the owner of a custom grid created with it (ADR-0128 §2). */
class CheckCustomWordUseCase(
    private val customPuzzles: CustomPuzzleRepository,
    private val validateWord: ValidateWordUseCase,
) {
    fun execute(
        puzzleId: UUID,
        callerId: UUID,
        cells: List<FilledCellInput>,
    ): ValidateWordOutcome {
        val custom = customPuzzles.find(puzzleId)
        // One answer for every refusal, so a daily id looks exactly like an unknown one.
        if (custom == null || !custom.confirmWords || custom.ownerId != callerId) return ValidateWordOutcome.PuzzleNotFound
        return validateWord.execute(puzzleId, cells)
    }
}
