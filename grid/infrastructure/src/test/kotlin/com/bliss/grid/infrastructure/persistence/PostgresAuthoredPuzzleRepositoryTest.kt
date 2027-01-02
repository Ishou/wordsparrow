package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isTrue
import com.bliss.grid.application.correction.BlocklistPreview
import com.bliss.grid.application.correction.CorrectionPreview
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.domain.correction.ClueCorrection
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
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresAuthoredPuzzleRepositoryTest : AuthoredPuzzleRepositoryContract() {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    override lateinit var repository: AuthoredPuzzleRepository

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
        repository = PostgresAuthoredPuzzleRepository(dataSource)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::dataSource.isInitialized) return
        onConnection { conn -> conn.createStatement().use { it.executeUpdate("TRUNCATE authored_puzzles, puzzle_verify_usage CASCADE") } }
    }

    @Test
    fun `a row in the format of the first grids tells which words are its author's`() {
        val id = create().puzzleId
        val placements =
            listOf("LEA", "GALA").mapIndexed { row, letters ->
                """{"wordText":"$letters","wordLemma":"$letters","clues":[{"text":"La fêtée","theme":null}],"chosenClueIndex":0,""" +
                    """"cluePositionRow":$row,"cluePositionColumn":0,"direction":"RIGHT","separators":[]}"""
            }
        onConnection { conn ->
            conn.prepareStatement("UPDATE authored_puzzles SET payload = ?::jsonb, entries = ?::jsonb WHERE puzzle_id = ?").use {
                it.setString(1, """{"width":7,"height":2,"placements":$placements}""")
                it.setString(2, """[{"word":"Léa","clue":"La fêtée"}]""")
                it.setObject(3, id)
                it.executeUpdate()
            }
        }

        val found = (repository.find(id) as AuthoredPuzzleState.Live).puzzle

        assertThat(found.authorPlacements.map { it.word.text }).isEqualTo(listOf("LEA"))
    }

    @Test
    fun `neither a refused row nor an unreadable one puts its words in the error`() {
        val puzzle = create()
        val refusedByTheDomain = create()
        onConnection { conn ->
            val word = "replace(payload::text, '\"OR\"', '\"SECRET3\"')::jsonb"
            val refused = "SET payload = $word WHERE puzzle_id = '${refusedByTheDomain.puzzleId}'"
            conn.createStatement().use { it.executeUpdate("UPDATE authored_puzzles $refused") }
            conn.createStatement().use {
                it.executeUpdate("UPDATE authored_puzzles SET entries = '[{\"klue\":\"SECRET\"}]' WHERE puzzle_id = '${puzzle.puzzleId}'")
            }
        }
        val database = BlissDatabase(poolName = "authored-errors", maxPoolSize = 2, requireUrl = true)
        System.setProperty("DATABASE_URL", pg.jdbcUrl.replace("jdbc:postgresql://", "postgres://${pg.username}:${pg.password}@"))
        val errors =
            try {
                database.start()
                listOf(
                    runCatching { repository.find(puzzle.puzzleId) },
                    runCatching { repository.find(refusedByTheDomain.puzzleId) },
                    runCatching {
                        database.dataSource()!!.connection.use { conn ->
                            conn.createStatement().use { it.executeUpdate("INSERT INTO authored_puzzles (author_name) VALUES ('SECRET')") }
                        }
                    },
                )
            } finally {
                System.clearProperty("DATABASE_URL")
                database.stop()
            }
        errors.forEach { assertThat(it.exceptionOrNull()!!.stackTraceToString()).doesNotContain("SECRET") }
    }

    @Test
    fun `no text of a removed grid stays in the table that players' routes read`() {
        val id = createNamed().puzzleId

        repository.remove(id, DAY)

        val left = "SELECT num_nonnulls(author_name, name, entries, payload) FROM authored_puzzles WHERE puzzle_id = '$id'"
        assertThat(
            onConnection { conn ->
                conn.createStatement().use { stmt -> stmt.executeQuery(left).use { it.next() && it.getInt(1) == 0 } }
            },
        ).isTrue()
    }

    @Test
    fun `blocklisting a word never finds nor deletes an author's grid`() {
        val puzzle = create()
        val backfill = PostgresBlocklistBackfill(dataSource)

        assertThat(backfill.remainingWork("OR").isEmpty).isTrue()
        assertThat(backfill.deleteSolo(puzzle.puzzleId)).isFalse()
        assertThat(PostgresBlocklistPreviewQuery(dataSource).preview("OR")).isEqualTo(BlocklistPreview(0, 0))
        assertUntouched(puzzle)
    }

    @Test
    fun `correcting a clue never rewrites an author's grid`() {
        val puzzle = create()
        val correction = ClueCorrection(ClueCorrection.Kind.REPLACE, oldClueText = "métal", newClueText = "Jaune")
        val backfill = PostgresGridBackfill(dataSource)

        assertThat(backfill.countMatching(correction)).isEqualTo(0)
        assertThat(backfill.patchBatch(correction, limit = 10).patched).isEqualTo(0)
        assertThat(PostgresCorrectionPreviewQuery(dataSource).preview("métal", null)).isEqualTo(CorrectionPreview(0, 0))
        assertUntouched(puzzle)
    }

    @Test
    fun `listing the clues in use never shows an author's`() {
        create()

        assertThat(PostgresGridClueEnumerationQuery(dataSource).enumerate(emptySet())).isEmpty()
    }

    @Test
    fun `a grid of an author can be verified though it is not in puzzles`() {
        val puzzle = create()

        val recorded =
            onConnection { PostgresVerifyUsageRepository(dataSource).tryRecord(it, puzzle.puzzleId, UUID.randomUUID(), DAY) }

        assertThat(recorded.allowed).isTrue()
    }
}
