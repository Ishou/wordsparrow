package com.bliss.grid.infrastructure.events

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import com.bliss.grid.application.puzzle.CustomPuzzle
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.generation.ClueId
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.bliss.grid.infrastructure.persistence.PostgresAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresClueCooldownRepository
import com.bliss.grid.infrastructure.persistence.PostgresCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresHintUsageRepository
import com.bliss.grid.infrastructure.persistence.PostgresPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresVerifyUsageRepository
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import io.nats.client.Connection
import io.nats.client.Nats
import io.nats.client.Options
import io.nats.client.api.StorageType
import io.nats.client.api.StreamConfiguration
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.GenericContainer
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.containers.wait.strategy.Wait
import org.testcontainers.utility.DockerImageName
import java.time.Duration
import java.time.Instant
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class UserEventSubscribersIT {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var nats: GenericContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var natsConnection: Connection
    private lateinit var puzzles: PostgresPuzzleRepository
    private lateinit var hintUsage: PostgresHintUsageRepository
    private lateinit var verifyUsage: PostgresVerifyUsageRepository
    private lateinit var customPuzzles: PostgresCustomPuzzleRepository
    private lateinit var clueCooldown: PostgresClueCooldownRepository
    private lateinit var subscribers: UserEventSubscribers

    @BeforeAll
    fun startContainers() {
        assumeTrue(DockerClientFactory.instance().isDockerAvailable()) { "Docker daemon not available" }
        pg = PostgreSQLContainer(DockerImageName.parse("postgres:16-alpine")).apply { start() }
        nats =
            GenericContainer(DockerImageName.parse("nats:2.10-alpine"))
                .withCommand("-js")
                .withExposedPorts(NATS_PORT)
                .waitingFor(Wait.forLogMessage(".*Server is ready.*", 1))
        nats.start()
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
        hintUsage = PostgresHintUsageRepository(dataSource)
        verifyUsage = PostgresVerifyUsageRepository(dataSource)
        customPuzzles = PostgresCustomPuzzleRepository(dataSource, puzzles)
        clueCooldown = PostgresClueCooldownRepository(dataSource)

        val natsUrl = "nats://${nats.host}:${nats.getMappedPort(NATS_PORT)}"
        val options =
            Options
                .Builder()
                .server(natsUrl)
                .connectionTimeout(Duration.ofSeconds(5))
                .build()
        natsConnection = Nats.connect(options)
        val streamMgmt = natsConnection.jetStreamManagement()
        streamMgmt.addStream(
            StreamConfiguration
                .builder()
                .name("WORDSPARROW_USER_EVENTS")
                .subjects("wordsparrow.user.>")
                .storageType(StorageType.File)
                .build(),
        )
        val erase = EraseUserDataUseCase(hintUsage, verifyUsage, customPuzzles, PostgresAuthoredPuzzleRepository(dataSource), clueCooldown)
        subscribers = UserEventSubscribers(natsConnection.jetStream(), erase, eraseAgainAfter = Duration.ofSeconds(2))
        subscribers.start()
    }

    @AfterAll
    fun stopContainers() {
        if (::subscribers.isInitialized) subscribers.close()
        if (::natsConnection.isInitialized) natsConnection.close()
        if (::dataSource.isInitialized) dataSource.close()
        if (::nats.isInitialized) nats.stop()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun cleanTables() {
        if (!::dataSource.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.executeUpdate("TRUNCATE puzzles, puzzle_verify_usage CASCADE") }
        }
    }

    @Test
    fun `user_deleted message removes rows for that user and preserves others`() {
        val puzzleId = seedPuzzle()
        val deletedUser = UUID.randomUUID()
        val survivor = UUID.randomUUID()
        val now = Instant.parse("2026-06-30T12:00:00Z")
        val ten = Duration.ofMinutes(10)
        dataSource.connection.use { conn ->
            conn.autoCommit = false
            hintUsage.trySpend(conn, puzzleId, deletedUser, 3, ten, now)
            hintUsage.trySpend(conn, puzzleId, survivor, 3, ten, now)
            verifyUsage.tryRecord(conn, puzzleId, deletedUser, now)
            verifyUsage.tryRecord(conn, puzzleId, survivor, now)
            conn.commit()
        }
        val erasedGrid = seedCustomPuzzle(deletedUser)
        val keptGrid = seedCustomPuzzle(survivor)

        publishUserDeleted(deletedUser)

        // Erased row reads back as a full bucket (3 tokens); the survivor keeps its single spend (2 left).
        waitUntil(Duration.ofSeconds(2)) {
            hintUsage.budgetFor(puzzleId, deletedUser, 3, ten, now).tokensRemaining == 3 &&
                verifyUsage.cooldownFor(puzzleId, deletedUser, now).allowed &&
                customPuzzles.find(erasedGrid) == null &&
                clueCooldown.snapshot(deletedUser).currentSeq == 0L
        }
        assertThat(hintUsage.budgetFor(puzzleId, deletedUser, 3, ten, now).tokensRemaining).isEqualTo(3)
        assertThat(hintUsage.budgetFor(puzzleId, survivor, 3, ten, now).tokensRemaining).isEqualTo(2)
        assertThat(verifyUsage.cooldownFor(puzzleId, deletedUser, now).allowed).isEqualTo(true)
        assertThat(verifyUsage.cooldownFor(puzzleId, survivor, now).allowed).isEqualTo(false)
        assertThat(puzzles.get(erasedGrid)).isNull()
        assertThat(customPuzzles.find(erasedGrid)).isNull()
        assertThat(customPuzzles.find(keptGrid)).isNotNull()
        assertThat(clueCooldown.snapshot(deletedUser).currentSeq).isEqualTo(0L)
        assertThat(clueCooldown.snapshot(survivor).currentSeq).isEqualTo(1L)
    }

    @Test
    fun `a grid stored after the first erasure is erased by the second, which ends the event`() {
        val user = UUID.randomUUID()
        val earlier = seedCustomPuzzle(user)
        publishUserDeleted(user)
        waitUntil(Duration.ofSeconds(5)) { customPuzzles.find(earlier) == null }

        val later = seedCustomPuzzle(user)
        waitUntil(Duration.ofSeconds(10)) { customPuzzles.find(later) == null && unfinishedEvents() == 0L }

        assertThat(customPuzzles.find(later)).isNull()
        assertThat(unfinishedEvents()).isEqualTo(0L)
    }

    private fun unfinishedEvents(): Long =
        natsConnection.jetStreamManagement().getConsumerInfo("WORDSPARROW_USER_EVENTS", "grid-user-deleted").numAckPending

    private fun publishUserDeleted(userId: UUID) {
        val payload = """{"userId":"$userId","deletedAt":"${Instant.now()}"}"""
        natsConnection
            .jetStream()
            .publish("wordsparrow.user.deleted", payload.toByteArray(Charsets.UTF_8))
    }

    private fun seedPuzzle(): UUID {
        val puzzleId = UUID.randomUUID()
        puzzles.getOrCompute(puzzleId) { storedPuzzle() }
        return puzzleId
    }

    private fun seedCustomPuzzle(owner: UUID): UUID {
        val puzzleId = UUID.randomUUID()
        dataSource.connection.use { conn ->
            conn.autoCommit = false
            customPuzzles.create(conn, CustomPuzzle(puzzleId, owner, confirmWords = true), storedPuzzle())
            conn.commit()
        }
        clueCooldown.recordGeneration(bucketId = owner, usedClues = listOf(ClueId("OR", "metal")), rollMaxInclusive = 5)
        return puzzleId
    }

    private fun storedPuzzle(): StoredPuzzle {
        val grid =
            Grid.fromPlacements(
                width = 3,
                height = 3,
                placements =
                    listOf(
                        WordPlacement(
                            Word(text = "OR", definition = "metal"),
                            Position(Row(0), Column(0)),
                            Direction.RIGHT,
                        ),
                    ),
            )
        return StoredPuzzle(grid, "T", "fr", 3, Instant.parse("2026-04-24T15:30:00Z"))
    }

    private fun waitUntil(
        timeout: Duration,
        condition: () -> Boolean,
    ) {
        val deadline = System.nanoTime() + timeout.toNanos()
        while (System.nanoTime() < deadline) {
            if (condition()) return
            Thread.sleep(50)
        }
    }

    companion object {
        private const val NATS_PORT = 4222
    }
}
