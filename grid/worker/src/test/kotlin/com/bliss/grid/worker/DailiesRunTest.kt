package com.bliss.grid.worker

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import assertk.assertions.isTrue
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.bliss.grid.application.puzzle.DailySize
import com.bliss.grid.application.puzzle.GridGenerationPort
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.ClueId
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class DailiesRunTest {
    private val today = LocalDate.of(2026, 5, 13)
    private val dailies = InMemoryPuzzleRepository()
    private val small = dailies.smallDailies()
    private val policies = mutableListOf<ClueCooldownPolicy>()
    private val largePort = GridGenerationPort { _, _, _, _, _ -> gridOf("GRAND") }
    private val smallPort =
        GridGenerationPort { _, policy, _, _, _ ->
            policies += policy
            gridOf("PETIT")
        }
    private val noGrid = GridGenerationPort { _, _, _, _, _ -> null }

    private fun work(
        vararg args: String,
        large: GridGenerationPort = largePort,
        small: GridGenerationPort = smallPort,
    ) = makeDailies(dailiesRun(arrayOf(*args))!!, dailies, large, small, today, distill = true)

    @Test
    fun `the nightly job makes seven large dailies, then four small ones under their own title`() {
        assertThat(work("--ensure-dailies")).isEqualTo(0)

        assertThat(shown(dailies)).isEqualTo(List(7) { "$it Grille du jour GRAND" })
        assertThat(shown(small)).isEqualTo(List(4) { "$it Petite grille du jour PETIT" })
    }

    @Test
    fun `the nightly job keeps the small dailies already made`() {
        work("--ensure-dailies")
        val ids = (0L..3L).map { small.getCurrentForDate(today.plusDays(it))?.puzzleId }

        work("--ensure-dailies")

        assertThat((0L..3L).map { small.getCurrentForDate(today.plusDays(it))?.puzzleId }).isEqualTo(ids)
    }

    @Test
    fun `a replacement is for the large daily only, on the days asked`() {
        assertThat(work("--regenerate-dailies", "--start-offset", "1", "--window-days", "2")).isEqualTo(0)

        assertThat(shown(dailies)).containsExactly("1 Grille du jour GRAND", "2 Grille du jour GRAND")
        assertThat(shown(small)).isEqualTo(emptyList())
        assertThat(dailiesRun(arrayOf("--regenerate-dailies"))).isEqualTo(DailiesRun(listOf(DailySize.LARGE), force = true))
        assertThat(dailiesRun(arrayOf("--process-corrections"))).isNull()
    }

    @Test
    fun `the clues of the large daily are left out of the small one`() {
        dailies.insertDaily(UUID.randomUUID(), today.minusDays(3), StoredPuzzle(gridOf("AVANT"), "Grille du jour", "fr", 3, Instant.EPOCH))

        work("--ensure-dailies")

        assertThat(policies.first().isOnCooldown(ClueId("AVANT", "AVANT"))).isTrue()
        assertThat(policies.first().isOnCooldown(ClueId("GRAND", "GRAND"))).isTrue()
    }

    @Test
    fun `a size that fails or throws does not stop the other, and the job fails`() {
        assertThat(work("--ensure-dailies", large = { _, _, _, _, _ -> error("database gone") })).isEqualTo(1)
        assertThat(shown(small)).isEqualTo(List(4) { "$it Petite grille du jour PETIT" })

        assertThat(
            makeDailies(dailiesRun(arrayOf("--ensure-dailies"))!!, InMemoryPuzzleRepository(), largePort, noGrid, today, distill = true),
        ).isEqualTo(1)
    }

    @Test
    fun `a failed small day is never a line that the alert of the large daily reads`() {
        val lines = ListAppender<ILoggingEvent>().apply { start() }
        val logger = LoggerFactory.getLogger("com.bliss.grid.worker.SmallDailies") as Logger
        logger.addAppender(lines)

        work("--ensure-dailies", small = noGrid)

        logger.detachAppender(lines)
        val line = lines.list.single().formattedMessage
        assertThat(line).contains("event=ensure_small_dailies_summary")
        assertThat(line).contains("failed_count=1 skipped_count=3 failed_dates=[$today]")
        assertThat(line).doesNotContain("ensure_upcoming_dailies_summary")
    }

    private fun shown(repository: PuzzleRepository): List<String> =
        (-1L..8L).mapNotNull { offset ->
            repository.getCurrentForDate(today.plusDays(offset))?.puzzle?.let {
                "$offset ${it.title} ${it.grid.placements.single().word.text}"
            }
        }
}
