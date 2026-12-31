package com.bliss.grid.worker

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import ch.qos.logback.classic.Level
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.bliss.grid.application.puzzle.GridGenerationPort
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.StoredDailyPuzzle
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.GridLayout
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

class MainTest {
    private val today: LocalDate = LocalDate.of(2026, 5, 13)
    private lateinit var appender: ListAppender<ILoggingEvent>
    private lateinit var logger: Logger

    @BeforeEach
    fun attachAppender() {
        logger = LoggerFactory.getLogger("com.bliss.grid.worker.Main") as Logger
        appender = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(appender)
    }

    @AfterEach
    fun detachAppender() {
        logger.detachAppender(appender)
    }

    @Test
    fun `executeAndExit returns 0 when every day is already persisted`() {
        val repo = PreseededRepo()
        for (offset in 0 until 7) {
            val date = today.plusDays(offset.toLong())
            repo.seedDaily(date, newStoredPuzzle())
        }

        val exit = executeAndExit(repo, ExplodingPort, today = today)

        assertThat(exit).isEqualTo(0)
        val summary = appender.list.single { it.formattedMessage.contains("event=ensure_upcoming_dailies_summary") }
        assertThat(summary.level).isEqualTo(Level.INFO)
        assertThat(summary.formattedMessage).contains("persisted_count=7")
        assertThat(summary.formattedMessage).contains("generated_count=0")
        assertThat(summary.formattedMessage).contains("failed_count=0")
        assertThat(summary.formattedMessage).contains("failed_dates=[]")
        assertThat(summary.formattedMessage).contains("skipped_count=0")
        assertThat(summary.formattedMessage).contains("skipped_dates=[]")
    }

    @Test
    fun `executeAndExit with force regenerates even already-persisted days`() {
        val repo = PreseededRepo()
        for (offset in 0 until 7) {
            repo.seedDaily(today.plusDays(offset.toLong()), newStoredPuzzle())
        }

        val exit = executeAndExit(repo, SuccessfulPort, today = today, force = true)

        assertThat(exit).isEqualTo(0)
        val summary = appender.list.single { it.formattedMessage.contains("event=ensure_upcoming_dailies_summary") }
        assertThat(summary.formattedMessage).contains("persisted_count=0")
        assertThat(summary.formattedMessage).contains("generated_count=7")
    }

    @Test
    fun `executeAndExit honours a custom windowDays span`() {
        val exit =
            executeAndExit(
                PreseededRepo(),
                SuccessfulPort,
                today = today,
                force = true,
                windowDays = 15,
            )

        assertThat(exit).isEqualTo(0)
        val summary = appender.list.single { it.formattedMessage.contains("event=ensure_upcoming_dailies_summary") }
        assertThat(summary.formattedMessage).contains("generated_count=15")
    }

    @Test
    fun `executeAndExit purges the generated dates and a purge failure leaves the exit code unchanged`() {
        val sender = CloudflarePurgeTest.RecordingSender(status = 500)
        val hook =
            EdgePurgeHook(
                env = mapOf("CLOUDFLARE_ZONE_ID" to "zone", "CLOUDFLARE_PURGE_TOKEN" to "tok")::get,
                sender = sender,
            )

        val exit =
            executeAndExit(
                PreseededRepo(),
                SuccessfulPort,
                today = today,
                force = true,
                edgePurgeHook = hook,
            )

        assertThat(exit).isEqualTo(0)
        val body = sender.calls.single().jsonBody
        for (offset in 0 until 7) {
            assertThat(body).contains("?date=${today.plusDays(offset.toLong())}")
        }
    }

    @Test
    fun `executeAndExit does not purge when every day was already persisted`() {
        val repo = PreseededRepo()
        for (offset in 0 until 7) {
            repo.seedDaily(today.plusDays(offset.toLong()), newStoredPuzzle())
        }
        val sender = CloudflarePurgeTest.RecordingSender()
        val hook =
            EdgePurgeHook(
                env = mapOf("CLOUDFLARE_ZONE_ID" to "zone", "CLOUDFLARE_PURGE_TOKEN" to "tok")::get,
                sender = sender,
            )

        val exit = executeAndExit(repo, ExplodingPort, today = today, edgePurgeHook = hook)

        assertThat(exit).isEqualTo(0)
        assertThat(sender.calls).isEmpty()
    }

    @Test
    fun `purgeRegeneratedDailies purges every regenerated date through the edge hook`() {
        val sender = CloudflarePurgeTest.RecordingSender()
        val hook =
            EdgePurgeHook(
                env = mapOf("CLOUDFLARE_ZONE_ID" to "zone", "CLOUDFLARE_PURGE_TOKEN" to "tok")::get,
                sender = sender,
            )

        purgeRegeneratedDailies(listOf(today, today.plusDays(1)), edgePurgeHook = hook)

        val body = sender.calls.single().jsonBody
        assertThat(body).contains("?date=$today")
        assertThat(body).contains("?date=${today.plusDays(1)}")
    }

    @Test
    fun `purgeRegeneratedDailies does not purge when nothing was regenerated`() {
        val sender = CloudflarePurgeTest.RecordingSender()
        val hook =
            EdgePurgeHook(
                env = mapOf("CLOUDFLARE_ZONE_ID" to "zone", "CLOUDFLARE_PURGE_TOKEN" to "tok")::get,
                sender = sender,
            )

        purgeRegeneratedDailies(emptyList(), edgePurgeHook = hook)

        assertThat(sender.calls).isEmpty()
    }

    @Test
    fun `intArg parses equals and space forms and falls back to default`() {
        assertThat(intArg(arrayOf("--start-offset", "-7"), "--start-offset", 0)).isEqualTo(-7)
        assertThat(intArg(arrayOf("--window-days=15"), "--window-days", 7)).isEqualTo(15)
        assertThat(intArg(arrayOf("--regenerate-dailies"), "--start-offset", 0)).isEqualTo(0)
        assertThat(intArg(arrayOf("--start-offset", "NaN"), "--start-offset", 3)).isEqualTo(3)
    }

    @Test
    fun `executeAndExit returns 1 and logs failed plus skipped dates when first day fails`() {
        val repo = PreseededRepo()
        val failingPort =
            object : GridGenerationPort {
                override fun generate(
                    randomSeed: Long,
                    cooldownPolicy: ClueCooldownPolicy,
                    attempts: Int,
                    perAttemptTimeoutMs: Long,
                    recentLayouts: Set<GridLayout>,
                ): Grid? = null
            }

        val exit = executeAndExit(repo, failingPort, today = today)

        assertThat(exit).isEqualTo(1)
        val summary = appender.list.single { it.formattedMessage.contains("event=ensure_upcoming_dailies_summary") }
        // Stop-on-failure: day 1 fails, days 2..7 are skipped (never attempted) so cooldown ordering stays consistent.
        assertThat(summary.formattedMessage).contains("failed_count=1")
        assertThat(summary.formattedMessage).contains("skipped_count=6")
        assertThat(summary.formattedMessage).contains(today.toString())
    }

    @Test
    fun `executeAndExit invokes the port once per date when distilling`() {
        val repo = PreseededRepo()
        val port = CountingPort()
        executeAndExit(repo, port, today = today, distill = true, windowDays = 3)
        // Distillation is expensive + self-retrying, so the daily loop calls it exactly once per date (ADR-0117).
        assertThat(port.calls).isEqualTo(3)
    }

    @Test
    fun `executeAndExit runs best-of-N per date when not distilling`() {
        val repo = PreseededRepo()
        val port = CountingPort()
        executeAndExit(repo, port, today = today, windowDays = 1)
        // The cheap dense path keeps best-of-N candidates per date (ADR-0095), so it calls the port more than once.
        assertThat(port.calls).isGreaterThan(1)
    }

    private fun newStoredPuzzle(): StoredPuzzle {
        val word = Word(text = "ABCDE", definition = "test")
        val placement =
            WordPlacement(
                word = word,
                cluePosition = Position(Row(0), Column(0)),
                direction = Direction.DOWN_RIGHT,
                chosenClue = word.clues.first(),
            )
        return StoredPuzzle(
            grid = Grid.fromPlacements(width = 5, height = 5, placements = listOf(placement)),
            title = "Grille du jour",
            language = "fr",
            hintsAllowed = 3,
            createdAt = Instant.parse("2026-05-13T00:00:00Z"),
        )
    }

    private class PreseededRepo : PuzzleRepository {
        private val store = HashMap<UUID, StoredPuzzle>()
        private val byDate = HashMap<LocalDate, MutableList<UUID>>()

        fun seedDaily(
            date: LocalDate,
            value: StoredPuzzle,
        ) {
            val id = UUID.randomUUID()
            store[id] = value
            byDate.getOrPut(date) { mutableListOf() }.add(id)
        }

        override fun get(puzzleId: UUID): StoredPuzzle? = store[puzzleId]

        override fun getOrCompute(
            puzzleId: UUID,
            factory: () -> StoredPuzzle?,
        ): StoredPuzzle? {
            store[puzzleId]?.let { return it }
            val produced = factory() ?: return null
            return store.computeIfAbsent(puzzleId) { produced }
        }

        override fun getCurrentForDate(date: LocalDate): StoredDailyPuzzle? {
            val id = byDate[date]?.lastOrNull() ?: return null
            return store[id]?.let { StoredDailyPuzzle(id, it) }
        }
    }

    private object SuccessfulPort : GridGenerationPort {
        override fun generate(
            randomSeed: Long,
            cooldownPolicy: ClueCooldownPolicy,
            attempts: Int,
            perAttemptTimeoutMs: Long,
            recentLayouts: Set<GridLayout>,
        ): Grid {
            val word = Word(text = "ABCDE", definition = "test")
            val placement =
                WordPlacement(
                    word = word,
                    cluePosition = Position(Row(0), Column(0)),
                    direction = Direction.DOWN_RIGHT,
                    chosenClue = word.clues.first(),
                )
            return Grid.fromPlacements(width = 5, height = 5, placements = listOf(placement))
        }
    }

    private object ExplodingPort : GridGenerationPort {
        override fun generate(
            randomSeed: Long,
            cooldownPolicy: ClueCooldownPolicy,
            attempts: Int,
            perAttemptTimeoutMs: Long,
            recentLayouts: Set<GridLayout>,
        ): Grid = error("GridGenerationPort.generate must not be called when every day is already persisted")
    }

    private class CountingPort : GridGenerationPort {
        var calls = 0

        override fun generate(
            randomSeed: Long,
            cooldownPolicy: ClueCooldownPolicy,
            attempts: Int,
            perAttemptTimeoutMs: Long,
            recentLayouts: Set<GridLayout>,
        ): Grid {
            calls++
            val word = Word(text = "ABCDE", definition = "test")
            val placement =
                WordPlacement(
                    word = word,
                    cluePosition = Position(Row(0), Column(0)),
                    direction = Direction.DOWN_RIGHT,
                    chosenClue = word.clues.first(),
                )
            return Grid.fromPlacements(width = 5, height = 5, placements = listOf(placement))
        }
    }
}
