package com.bliss.grid.worker

import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement

/** A grid of one word, which is its own clue. */
internal fun gridOf(text: String): Grid {
    val word = Word(text, text)
    val placement = WordPlacement(word, Position(Row(0), Column(0)), Direction.DOWN_RIGHT, word.clues.first())
    return Grid.fromPlacements(width = 8, height = 8, placements = listOf(placement))
}
