package com.bliss.grid.infrastructure.persistence

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.messageContains
import com.bliss.grid.application.puzzle.DailySize
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.time.Instant
import java.time.LocalDate
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresPuzzleRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var repo: PostgresPuzzleRepository

    @BeforeAll
    fun startPostgres() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        pg = PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine")).apply { start() }
        dataSource =
            HikariDataSource(
                HikariConfig().apply {
                    jdbcUrl = pg.jdbcUrl
                    username = pg.username
                    password = pg.password
                },
            )
        Flyway
            .configure()
            .dataSource(dataSource)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        repo = PostgresPuzzleRepository(dataSource)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::repo.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.executeUpdate("TRUNCATE puzzles CASCADE") }
        }
    }

    @Test
    fun `get returns null for an unknown puzzleId`() {
        assertThat(repo.get(UUID.randomUUID())).isNull()
    }

    @Test
    fun `getOrCompute inserts on miss then reads back the same payload on hit`() {
        val id = UUID.randomUUID()
        val grid = sampleGrid()
        val stored =
            StoredPuzzle(
                grid = grid,
                title = "Test",
                language = "fr",
                hintsAllowed = 3,
                createdAt = Instant.parse("2026-04-24T15:30:00Z"),
            )

        val first = repo.getOrCompute(id) { stored }
        assertThat(first).isNotNull()
        assertThat(first!!.grid.width).isEqualTo(grid.width)
        assertThat(first.grid.placements).hasSize(grid.placements.size)
        assertThat(first.hintsAllowed).isEqualTo(3)

        // Second call must be a hit and return the same snapshot without
        // invoking the factory (verified by passing a factory that errors).
        val second = repo.getOrCompute(id) { error("factory should not run on hit") }
        assertThat(second).isNotNull()
        assertThat(
            second!!
                .grid.placements
                .first()
                .word.text,
        ).isEqualTo("OR")
        assertThat(second.title).isEqualTo("Test")
    }

    @Test
    fun `getOrCompute returns null when factory returns null - generation failure`() {
        val id = UUID.randomUUID()
        val result = repo.getOrCompute(id) { null }
        assertThat(result).isNull()
        // No row should have been inserted.
        assertThat(repo.get(id)).isNull()
    }

    @Test
    fun `payload round-trips placements and lemmas`() {
        val id = UUID.randomUUID()
        val grid =
            Grid.fromPlacements(
                width = 6,
                height = 5,
                placements =
                    listOf(
                        WordPlacement(
                            Word(text = "PARIS", definition = "Capitale", lemma = "PARIS"),
                            Position(Row(0), Column(0)),
                            Direction.RIGHT,
                        ),
                    ),
            )
        val stored = StoredPuzzle(grid, "T", "fr", 3, Instant.parse("2026-04-24T15:30:00Z"))

        repo.getOrCompute(id) { stored }
        val loaded = repo.get(id)

        assertThat(loaded).isNotNull()
        val placement = loaded!!.grid.placements.single()
        assertThat(placement.word.text).isEqualTo("PARIS")
        assertThat(placement.word.lemma).isEqualTo("PARIS")
        assertThat(placement.cluePosition.row.value).isEqualTo(0)
        assertThat(placement.cluePosition.column.value).isEqualTo(0)
    }

    @Test
    fun `getCurrentForDate returns the most recently created row for the date`() {
        val date = LocalDate.parse("2026-05-09")
        repo.insertDaily(UUID.randomUUID(), date, storedAt("2026-05-09T00:00:00Z", sampleGrid()))
        val newerId = UUID.randomUUID()
        repo.insertDaily(newerId, date, storedAt("2026-05-09T06:00:00Z", wideGrid()))

        val current = repo.getCurrentForDate(date)

        assertThat(current).isNotNull()
        assertThat(current!!.puzzleId).isEqualTo(newerId)
        assertThat(current.puzzle.grid.width).isEqualTo(6)
    }

    @Test
    fun `getCurrentForDate returns null for a date with no row`() {
        assertThat(repo.getCurrentForDate(LocalDate.parse("2026-05-09"))).isNull()
    }

    @Test
    fun `insertDaily appends a fresh row rather than overwriting the prior one`() {
        val date = LocalDate.parse("2026-05-09")
        val firstId = UUID.randomUUID()
        val secondId = UUID.randomUUID()
        repo.insertDaily(firstId, date, storedAt("2026-05-09T00:00:00Z", sampleGrid()))
        repo.insertDaily(secondId, date, storedAt("2026-05-09T06:00:00Z", sampleGrid()))

        // Both rows persist immutably; the prior id stays readable even after regeneration.
        assertThat(repo.get(firstId)).isNotNull()
        assertThat(repo.get(secondId)).isNotNull()
    }

    @Test
    fun `findCurrentSummariesByDates returns the latest summary per date`() {
        val d9 = LocalDate.parse("2026-05-09")
        val d10 = LocalDate.parse("2026-05-10")
        repo.insertDaily(UUID.randomUUID(), d9, storedAt("2026-05-09T00:00:00Z", sampleGrid()))
        val latestD9 = UUID.randomUUID()
        repo.insertDaily(latestD9, d9, storedAt("2026-05-09T06:00:00Z", sampleGrid()))
        repo.insertDaily(UUID.randomUUID(), d10, storedAt("2026-05-10T00:00:00Z", sampleGrid()))

        val byDate = repo.findCurrentSummariesByDates(listOf(d9, d10)).associateBy { it.puzzleDate }

        assertThat(byDate).hasSize(2)
        assertThat(byDate[d9]!!.puzzleId).isEqualTo(latestD9)
        assertThat(byDate[d10]).isNotNull()
    }

    @Test
    fun `on-demand rows carry a null puzzle_date and are absent from date resolution`() {
        repo.getOrCompute(UUID.randomUUID()) { storedAt("2026-05-09T00:00:00Z", sampleGrid()) }
        assertThat(repo.getCurrentForDate(LocalDate.parse("2026-05-09"))).isNull()
    }

    @Test
    fun `the two dailies of a date do not see each other, and both are read by id`() {
        val date = LocalDate.parse("2026-05-09")
        val small = repo.smallDailies()
        val largeId = UUID.randomUUID()
        val smallId = UUID.randomUUID()
        repo.insertDaily(largeId, date, storedAt("2026-05-09T00:00:00Z", sampleGrid()))
        assertThat(repo.dailySize to small.dailySize).isEqualTo(DailySize.LARGE to DailySize.SMALL)
        assertThat(small.getCurrentForDate(date)).isNull()

        small.insertDaily(UUID.randomUUID(), date, storedAt("2026-05-09T05:00:00Z", sampleGrid()))
        small.insertDaily(smallId, date, storedAt("2026-05-09T06:00:00Z", wideGrid()))

        assertThat(repo.getCurrentForDate(date)!!.puzzleId).isEqualTo(largeId)
        assertThat(small.getCurrentForDate(date)!!.puzzleId).isEqualTo(smallId)
        assertThat(repo.findCurrentSummariesByDates(listOf(date)).map { it.puzzleId to it.puzzleDate }).isEqualTo(listOf(largeId to date))
        assertThat(small.findCurrentSummariesByDates(listOf(date)).map { it.puzzleId to it.puzzleDate }).isEqualTo(listOf(smallId to date))
        assertThat(repo.get(smallId)).isNotNull()
    }

    @Test
    fun `a row cannot be the daily of both sizes`() {
        repo.insertDaily(UUID.randomUUID(), LocalDate.parse("2026-05-09"), storedAt("2026-05-09T00:00:00Z", sampleGrid()))

        assertFailure {
            dataSource.connection.use { conn ->
                conn.createStatement().use { it.executeUpdate("UPDATE puzzles SET small_daily_date = puzzle_date") }
            }
        }.messageContains("puzzles_one_daily_date")
    }

    private fun storedAt(
        createdAt: String,
        grid: Grid,
    ): StoredPuzzle = StoredPuzzle(grid, "Grille du jour", "fr", 3, Instant.parse(createdAt))

    private fun wideGrid(): Grid =
        Grid.fromPlacements(
            width = 6,
            height = 5,
            placements =
                listOf(
                    WordPlacement(
                        Word(text = "PARIS", definition = "Capitale"),
                        Position(Row(0), Column(0)),
                        Direction.RIGHT,
                    ),
                ),
        )

    private fun sampleGrid(): Grid =
        Grid.fromPlacements(
            width = 3,
            height = 3,
            placements =
                listOf(
                    WordPlacement(
                        Word(text = "OR", definition = "metal precieux"),
                        Position(Row(0), Column(0)),
                        Direction.RIGHT,
                    ),
                ),
        )
}
