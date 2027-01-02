package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.grid.application.puzzle.DailySize
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class InMemoryPuzzleRepositoryTest {
    private val word = Word("ABC", "Trois lettres")
    private val placement = WordPlacement(word, Position(Row(0), Column(0)), Direction.DOWN_RIGHT, word.clues.first())
    private val stored = StoredPuzzle(Grid.fromPlacements(4, 2, listOf(placement)), "Petite", "fr", 3, Instant.EPOCH)

    @Test
    fun `a small daily is found by id everywhere and by date only among the small ones`() {
        val large = InMemoryPuzzleRepository()
        val small = large.smallDailies()
        val date = LocalDate.parse("2026-05-09")
        val id = UUID.randomUUID()

        small.insertDaily(id, date, stored)

        assertThat(large.dailySize to small.dailySize).isEqualTo(DailySize.LARGE to DailySize.SMALL)
        assertThat(small.getCurrentForDate(date)?.puzzleId).isEqualTo(id)
        assertThat(large.getCurrentForDate(date)).isNull()
        assertThat(large.get(id)).isEqualTo(stored)
    }
}
