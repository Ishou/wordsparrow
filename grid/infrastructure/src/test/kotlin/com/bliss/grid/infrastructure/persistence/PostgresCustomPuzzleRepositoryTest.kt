package com.bliss.grid.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.grid.application.puzzle.CustomPuzzle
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
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresCustomPuzzleRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var puzzles: PostgresPuzzleRepository
    private lateinit var custom: PostgresCustomPuzzleRepository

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
        puzzles = PostgresPuzzleRepository(dataSource)
        custom = PostgresCustomPuzzleRepository(dataSource, puzzles)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::dataSource.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.executeUpdate("TRUNCATE puzzles CASCADE") }
        }
    }

    @Test
    fun `a created grid reads back with its owner and setting`() {
        val owner = UUID.randomUUID()
        val id = create(owner, confirmWords = true)

        assertThat(custom.find(id)).isEqualTo(CustomPuzzle(id, owner, confirmWords = true))
        assertThat(puzzles.get(id)?.grid?.width).isEqualTo(3)
    }

    @Test
    fun `an ordinary puzzle is not a custom one`() {
        val id = UUID.randomUUID()
        puzzles.getOrCompute(id) { stored(DAY) }

        assertThat(custom.find(id)).isNull()
    }

    @Test
    fun `nothing is stored when the transaction rolls back`() {
        val id = UUID.randomUUID()
        dataSource.connection.use { conn ->
            conn.autoCommit = false
            custom.create(conn, CustomPuzzle(id, UUID.randomUUID(), false), stored(DAY))
            conn.rollback()
        }

        assertThat(puzzles.get(id)).isNull()
        assertThat(custom.find(id)).isNull()
    }

    @Test
    fun `list returns the owner's grids newest first, up to the limit`() {
        val owner = UUID.randomUUID()
        create(owner, createdAt = DAY)
        val second = create(owner, createdAt = DAY.plusSeconds(60))
        val third = create(owner, createdAt = DAY.plusSeconds(120))
        create(UUID.randomUUID(), createdAt = DAY.plusSeconds(180))

        assertThat(custom.listByOwner(owner, limit = 2).map { it.puzzleId }).isEqualTo(listOf(third, second))
    }

    @Test
    fun `deleteByOwner removes the grids of that owner only`() {
        val owner = UUID.randomUUID()
        val mine = create(owner)
        val other = create(UUID.randomUUID())

        assertThat(custom.deleteByOwner(owner)).isEqualTo(1)
        assertThat(puzzles.get(mine)).isNull()
        assertThat(custom.find(mine)).isNull()
        assertThat(custom.find(other)).isNotNull()
        assertThat(custom.deleteByOwner(owner)).isEqualTo(0)
    }

    private fun create(
        owner: UUID,
        confirmWords: Boolean = false,
        createdAt: Instant = DAY,
    ): UUID {
        val id = UUID.randomUUID()
        dataSource.connection.use { custom.create(it, CustomPuzzle(id, owner, confirmWords), stored(createdAt)) }
        return id
    }

    private fun stored(createdAt: Instant): StoredPuzzle {
        val word = WordPlacement(Word(text = "OR", definition = "metal"), Position(Row(0), Column(0)), Direction.RIGHT)
        return StoredPuzzle(Grid.fromPlacements(width = 3, height = 3, placements = listOf(word)), "T", "fr", 3, createdAt)
    }

    private companion object {
        val DAY: Instant = Instant.parse("2026-04-24T15:30:00Z")
    }
}
