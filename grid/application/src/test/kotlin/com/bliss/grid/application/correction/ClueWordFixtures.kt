package com.bliss.grid.application.correction

import com.bliss.grid.application.puzzle.PuzzleReader
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import java.time.Instant
import java.util.UUID

internal val PUZZLE_ID: UUID = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6e")

internal fun painAndAile(
    painClue: String,
    aileClue: String,
): Grid =
    Grid.fromPlacements(
        width = 5,
        height = 5,
        placements =
            listOf(
                WordPlacement(Word("PAIN", painClue), Position(Row(1), Column(0)), Direction.RIGHT),
                WordPlacement(Word("AILE", aileClue), Position(Row(0), Column(2)), Direction.DOWN),
            ),
    )

internal fun storing(grid: Grid): PuzzleReader {
    val stored = StoredPuzzle(grid, "T", "fr", hintsAllowed = 3, createdAt = Instant.parse("2026-04-24T15:30:00Z"))
    return object : PuzzleReader {
        override fun get(puzzleId: UUID): StoredPuzzle? = stored.takeIf { puzzleId == PUZZLE_ID }
    }
}

internal fun replace(
    old: String,
    new: String,
    word: String?,
) = ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = old, wordText = word, newClueText = new)
