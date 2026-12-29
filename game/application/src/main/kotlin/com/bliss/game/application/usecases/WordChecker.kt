package com.bliss.game.application.usecases

import com.bliss.game.application.ports.WordValidator
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.Position
import com.bliss.game.domain.wordPositions
import com.bliss.game.domain.wordsContaining
import kotlinx.coroutines.CancellationException
import org.slf4j.Logger

/** What grid said of the words just completed; cells already locked are in neither. [unanswered] when it could not judge them all. */
internal data class WordVerdict(
    val correct: Map<Position, Letter>,
    val rejected: Set<Position>,
    val unanswered: Boolean,
)

/** Asks grid about the full words that contain the cell just written, or about all of them without it. Called outside the lobby's lock, since it is an HTTP call. */
internal class WordChecker(
    private val wordValidator: WordValidator,
    private val log: Logger,
) {
    suspend fun check(
        lobbyId: LobbyId,
        puzzle: GamePuzzle,
        written: Position?,
        letters: Map<Position, Letter>,
        locked: Set<Position>,
    ): WordVerdict {
        val correct = mutableMapOf<Position, Letter>()
        val rejected = mutableSetOf<Position>()
        var unanswered = false
        val words = if (written == null) puzzle.clues.map(::wordPositions) else puzzle.wordsContaining(written)
        for (word in words) {
            // Skipped only when locked as a whole: a word that crosses a locked one still has cells to check.
            if (word.all { it in locked } || !letters.keys.containsAll(word)) continue
            val submitted = word.associateWith(letters::getValue)
            val fresh = submitted - locked
            when (verdictOn(lobbyId, puzzle, written, submitted)) {
                true -> correct += fresh
                false -> rejected += fresh.keys
                null -> unanswered = true
            }
        }
        return WordVerdict(correct, rejected, unanswered)
    }

    /** Null when grid could not answer: the letter is already written, so the player only misses the verdict (ADR-0084). */
    private suspend fun verdictOn(
        lobbyId: LobbyId,
        puzzle: GamePuzzle,
        written: Position?,
        word: Map<Position, Letter>,
    ): Boolean? =
        try {
            wordValidator.isWordCorrect(puzzle.id, word)
        } catch (cause: CancellationException) {
            throw cause
        } catch (cause: Exception) {
            // ERROR not WARN: no word can be found while this lasts, so it must trip the ERROR-log-burst alert.
            log.error(
                "coop.word_validate_failed lobbyId={} puzzleId={} position={} cause={}",
                lobbyId.value,
                puzzle.id,
                written,
                cause.message,
                cause,
            )
            null
        }
}
