package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.PuzzleReportReason
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.domain.model.Grid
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
import java.sql.Connection
import java.time.Instant
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresPuzzleReportRepositoryTest : PuzzleReportRepositoryContract() {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    override lateinit var authored: AuthoredPuzzleRepository
    override lateinit var reports: PuzzleReportRepository

    override fun <T> onConnection(block: (Connection) -> T): T = dataSource.connection.use(block)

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
        authored = PostgresAuthoredPuzzleRepository(dataSource)
        reports = PostgresPuzzleReportRepository(dataSource)
    }

    @Test
    fun `erasing a grid, by its author or by the maintainer, deletes its reports`() {
        val owner = UUID.randomUUID()
        val now = Instant.parse("2026-12-29T10:00:00Z")
        val ids =
            List(3) { UUID.randomUUID() }.onEach { id ->
                val grid = Grid.fromPlacements(3, 3, emptyList())
                onConnection { authored.create(it, AuthoredPuzzle(id, owner, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, now)) }
                reports.report(id, PuzzleReportReason.INSULT, now)
            }

        authored.erase(ids[0], now, owner)
        authored.remove(ids[1], now)

        val left =
            onConnection { conn ->
                conn.createStatement().use { stmt ->
                    stmt.executeQuery("SELECT puzzle_id FROM authored_puzzle_reports").use { rs ->
                        buildList { while (rs.next()) add(rs.getObject(1, UUID::class.java)) }
                    }
                }
            }
        assertThat(left).isEqualTo(listOf(ids[2]))
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::dataSource.isInitialized) return
        onConnection { conn -> conn.createStatement().use { it.executeUpdate("TRUNCATE authored_puzzles CASCADE") } }
    }
}
