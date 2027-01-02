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
import java.util.concurrent.CompletableFuture
import java.util.concurrent.TimeUnit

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

    private val owner = UUID.randomUUID()

    private fun create(): UUID {
        val grid = Grid.fromPlacements(3, 3, emptyList())
        val puzzle = AuthoredPuzzle(UUID.randomUUID(), owner, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, NOW)
        onConnection { authored.create(it, puzzle) }
        return puzzle.puzzleId
    }

    private fun gridsWithReports(): List<UUID> =
        onConnection { conn ->
            conn.createStatement().use { stmt ->
                stmt.executeQuery("SELECT puzzle_id FROM authored_puzzle_reports").use { rs ->
                    buildList { while (rs.next()) add(rs.getObject(1, UUID::class.java)) }
                }
            }
        }

    /** Runs [second] while the transaction of [first] is open, and commits it once [second] waits for a lock. */
    private fun <T> duringTransactionOf(
        first: String,
        second: () -> T,
    ): T =
        onConnection { conn ->
            conn.autoCommit = false
            conn.createStatement().use { it.executeUpdate(first) }
            val result = CompletableFuture.supplyAsync(second)
            val waiting = "SELECT count(*) FROM pg_stat_activity WHERE datname = current_database() AND wait_event_type = 'Lock'"
            val deadline = System.nanoTime() + 5_000_000_000
            while (!result.isDone && System.nanoTime() < deadline) {
                // From another connection: inside a transaction this view never changes.
                val blocked =
                    onConnection { other ->
                        other.createStatement().use { stmt -> stmt.executeQuery(waiting).use { it.next() && it.getInt(1) > 0 } }
                    }
                if (blocked) break
                Thread.sleep(10)
            }
            conn.commit()
            conn.autoCommit = true
            result.get(5, TimeUnit.SECONDS)
        }

    @Test
    fun `erasing or removing a grid deletes its reports`() {
        val ids = List(4) { create().also { reports.report(it, PuzzleReportReason.INSULT, NOW) } }

        authored.erase(ids[0], NOW, owner)
        authored.eraseAny(ids[1], NOW)
        authored.remove(ids[2], NOW)

        assertThat(gridsWithReports()).isEqualTo(listOf(ids[3]))
    }

    @Test
    fun `a report that arrives while the grid is being erased leaves nothing`() {
        val id = create()
        val erase =
            "UPDATE authored_puzzles SET author_name = NULL, entries = NULL, payload = NULL, erased_at = now() " +
                "WHERE puzzle_id = '$id'"

        assertThat(duringTransactionOf(erase) { reports.report(id, PuzzleReportReason.INSULT, NOW) }).isEqualTo(false)

        assertThat(gridsWithReports()).isEqualTo(emptyList())
    }

    @Test
    fun `erasing a grid while a report is being written deletes that report too`() {
        val id = create()
        val report =
            "INSERT INTO authored_puzzle_reports (puzzle_id, reason, report_count, last_reported_at) " +
                "SELECT puzzle_id, 'insult', 1, now() FROM authored_puzzles WHERE puzzle_id = '$id' FOR SHARE"

        assertThat(duringTransactionOf(report) { authored.erase(id, NOW, owner) }).isEqualTo(true)

        assertThat(gridsWithReports()).isEqualTo(emptyList())
    }

    @Test
    fun `a grid whose account is being deleted cannot be put back`() {
        val id = create().also { authored.remove(it, NOW) }

        val restored = duringTransactionOf("DELETE FROM authored_puzzles WHERE owner_id = '$owner'") { authored.restore(id, NOW) }

        assertThat(restored).isEqualTo(false)
        assertThat(authored.find(id)).isEqualTo(null)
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

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-29T10:00:00Z")
    }
}
