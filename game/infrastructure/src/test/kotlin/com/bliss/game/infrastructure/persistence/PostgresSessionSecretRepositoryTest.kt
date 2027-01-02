package com.bliss.game.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.game.domain.SessionId
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.runBlocking
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.time.Duration
import java.time.Instant

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresSessionSecretRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var repo: PostgresSessionSecretRepository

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
                    maximumPoolSize = 4
                },
            )
        Flyway
            .configure()
            .dataSource(dataSource)
            .locations("classpath:db/migration")
            .load()
            .migrate()
        repo = PostgresSessionSecretRepository(dataSource)
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @Test
    fun `the first hash stays until it is forgotten`() =
        runBlocking {
            val session = SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b")
            assertThat(repo.find(session)).isNull()
            assertThat(repo.remember(session, "first")).isEqualTo("first")
            assertThat(repo.remember(session, "second")).isEqualTo("first")
            assertThat(repo.find(session)).isEqualTo("first")

            repo.forget(session)

            assertThat(repo.find(session)).isNull()
        }

    @Test
    fun `an old session without a seat, a race grid or a group is forgotten, the others are not`() =
        runBlocking {
            val (seated, gone, recent, racer, friend) =
                listOf(
                    "a",
                    "b",
                    "c",
                    "d",
                    "e",
                ).map { SessionId("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6$it") }
            for (session in listOf(seated, gone, recent, racer, friend)) repo.remember(session, "hash")
            dataSource.connection.use { conn ->
                conn.createStatement().use {
                    it.executeUpdate(
                        """
                        INSERT INTO lobbies (id, code, owner_session_id, state, grid_width, grid_height, last_activity_at)
                        VALUES ('7gQ2xK9p', 'A2B3C4', '${seated.value}', 'WAITING', 7, 7, now());
                        INSERT INTO lobby_players (lobby_id, session_id, pseudonym, joined_at)
                        VALUES ('7gQ2xK9p', '${seated.value}', 'Ana', now());
                        INSERT INTO race_grids (lobby_id, puzzle_id, session_id, pseudonym, seat, joined_at, letters)
                        VALUES ('7gQ2xK9p', '${seated.value}', '${racer.value}', 'Bob', 1, now(), '[]');
                        INSERT INTO friend_groups (id, code, name) VALUES ('${seated.value}', 'K7MPQ2XRTH', 'Amis');
                        INSERT INTO friend_group_members (id, group_id, session_id, pseudonym, joined_at, seen_on, is_creator)
                        VALUES ('${friend.value}', '${seated.value}', '${friend.value}', 'Léa', now(), now(), false);
                        UPDATE session_secrets SET created_at = now() - interval '40 days' WHERE session_id <> '${recent.value}';
                        """.trimIndent(),
                    )
                }
            }

            assertThat(repo.forgetUnseated(Instant.now().minus(Duration.ofDays(30)))).isEqualTo(1)

            assertThat(repo.find(gone)).isNull()
            assertThat(listOf(seated, recent, racer, friend).map { repo.find(it) }).isEqualTo(List(4) { "hash" })
        }
}
