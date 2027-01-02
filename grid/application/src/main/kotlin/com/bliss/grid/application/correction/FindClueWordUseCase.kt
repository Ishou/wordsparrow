package com.bliss.grid.application.correction

import com.bliss.grid.application.puzzle.PuzzleReader
import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.domain.correction.ClueCorrections
import com.bliss.grid.domain.model.WordPlacement
import java.util.UUID

/** Finds the word a clue belongs to in a stored grid; the grid may wait for its backfill, so clues are read through the corrections (ADR-0108). */
class FindClueWordUseCase(
    private val puzzles: PuzzleReader,
    private val activeCorrections: () -> List<ClueCorrection>,
) {
    /** The word whose clue reads [clueText] today. */
    fun current(
        puzzleId: UUID,
        clueText: String,
    ): ClueWord {
        val placements = placementsOf(puzzleId) ?: return ClueWord.NotOnPuzzle
        val history = ClueCorrections(activeCorrections())
        val matching = placements.filter { history.currentText(it.chosenClue.text, it.word.text) == clueText }.distinctBy { it.word.text }
        return when (matching.size) {
            0 -> if (wordsThatHad(clueText, placements, history).isEmpty()) ClueWord.NotOnPuzzle else ClueWord.AlreadyCorrected
            1 -> ClueWord.Found(matching.single().word.text, matching.single().chosenClue.text)
            else -> ClueWord.OnSeveralWords
        }
    }

    /** The word whose clue reads or used to read [clueText], or null when the grid cannot tell. */
    fun everHad(
        puzzleId: UUID,
        clueText: String,
    ): String? = placementsOf(puzzleId)?.let { wordsThatHad(clueText, it, ClueCorrections(activeCorrections())) }?.singleOrNull()

    private fun placementsOf(puzzleId: UUID): List<WordPlacement>? = puzzles.get(puzzleId)?.grid?.placements

    private fun wordsThatHad(
        clueText: String,
        placements: List<WordPlacement>,
        history: ClueCorrections,
    ): Set<String> =
        placements
            .filter { placement ->
                val word = placement.word.text
                val current = history.currentText(placement.chosenClue.text, word)
                current != null && current == history.currentText(clueText, word)
            }.mapTo(mutableSetOf()) { it.word.text }
}

sealed interface ClueWord {
    /** Not a data class, so that its text never prints the word. */
    class Found(
        val word: String,
        val storedText: String,
    ) : ClueWord

    sealed interface Unknown : ClueWord

    data object NotOnPuzzle : Unknown

    data object OnSeveralWords : Unknown

    data object AlreadyCorrected : Unknown
}
