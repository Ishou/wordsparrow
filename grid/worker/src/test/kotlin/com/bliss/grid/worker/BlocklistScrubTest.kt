package com.bliss.grid.worker

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import com.bliss.grid.application.correction.BackfillStatus
import com.bliss.grid.application.correction.BlocklistBackfillPort
import com.bliss.grid.application.correction.BlocklistWork
import com.bliss.grid.application.correction.CorrectionBackfillJob
import com.bliss.grid.application.correction.CorrectionWorkStore
import com.bliss.grid.application.correction.ExportableCorrection
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import org.junit.jupiter.api.Test
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class BlocklistScrubTest {
    private val day = LocalDate.of(2026, 5, 13)
    private val dailies = InMemoryPuzzleRepository()
    private val small = dailies.smallDailies()

    @Test
    fun `a blocked word has each daily made again on its own side, with its own generator and title`() {
        put(dailies, day, "GROSMOT")
        put(small, day, "GROSMOT")
        put(small, day.plusDays(1), "GROSMOT")
        put(dailies, day.plusDays(1), "INTACT")

        val scrub =
            blocklistScrub(
                NoStore,
                blocked,
                dailies,
                largePort = { _, _, _, _, _ -> gridOf("GRAND") },
                smallPort = { _, _, _, _, _ -> gridOf("PETIT") },
            )
        scrub.scrub(job)

        assertThat(shown(dailies)).containsExactly("Grille du jour GRAND", "before INTACT")
        assertThat(shown(small)).containsExactly("Petite grille du jour PETIT", "Petite grille du jour PETIT")
        assertThat(scrub.regeneratedDates).isEqualTo(listOf(day))
    }

    private fun shown(repository: PuzzleRepository) =
        listOf(day, day.plusDays(1)).map { date ->
            repository.getCurrentForDate(date)!!.puzzle.let { "${it.title} ${it.grid.placements.single().word.text}" }
        }

    private fun put(
        repository: PuzzleRepository,
        date: LocalDate,
        text: String,
    ) = repository.insertDaily(UUID.randomUUID(), date, StoredPuzzle(gridOf(text), "before", "fr", 3, Instant.EPOCH))

    private val blocked =
        object : BlocklistBackfillPort {
            private var reads = 0

            override fun remainingWork(word: String): BlocklistWork {
                check(++reads < 10) { "the grids made again still hold the word" }
                return BlocklistWork(holding(dailies, word), emptyList(), holding(small, word))
            }

            override fun deleteSolo(puzzleId: UUID) = error("no solo grid here")

            private fun holding(
                repository: PuzzleRepository,
                word: String,
            ) = listOf(day, day.plusDays(1)).filter { date ->
                repository
                    .getCurrentForDate(date)!!
                    .puzzle.grid.placements
                    .any { it.word.text == word }
            }
        }

    private val job =
        CorrectionBackfillJob(
            UUID.randomUUID(),
            ClueCorrection(ClueCorrection.Kind.BLOCKLIST_WORD, wordText = "GROSMOT"),
            BackfillStatus.PENDING,
            null,
            0,
        )

    private object NoStore : CorrectionWorkStore {
        override fun backfillJobs(): List<CorrectionBackfillJob> = emptyList()

        override fun beginBackfill(
            correctionId: UUID,
            gridsMatched: Int,
        ) = Unit

        override fun heartbeatBackfill(
            correctionId: UUID,
            patchedDelta: Int,
        ) = Unit

        override fun completeBackfill(correctionId: UUID) = Unit

        override fun failBackfill(
            correctionId: UUID,
            error: String,
        ) = error(error)

        override fun exportableCorrections(): List<ExportableCorrection> = emptyList()

        override fun markExported(correctionId: UUID) = Unit
    }
}
