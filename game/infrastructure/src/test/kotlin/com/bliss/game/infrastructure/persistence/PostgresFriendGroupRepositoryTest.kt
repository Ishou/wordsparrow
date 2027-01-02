package com.bliss.game.infrastructure.persistence

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.GuestForgottenException
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupMemory
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.FriendGroupRepositoryContract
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
import java.sql.Connection
import java.sql.SQLException
import java.util.UUID
import javax.sql.DataSource

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresFriendGroupRepositoryTest : FriendGroupRepositoryContract() {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    override val repo by lazy { PostgresFriendGroupRepository(dataSource) }
    private val secrets by lazy { PostgresSessionSecretRepository(dataSource) }

    override suspend fun guest() = GroupPlayer.Guest(SessionId.unheld().also { secrets.remember(it, "hash") })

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
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @Test
    fun `a deleted account is given no line, by any way in`() =
        runBlocking<Unit> {
            val gone = account()
            val bob = guest()
            val group = stored()
            repo.mutate(group.id) { it.joinedBy(bob, Pseudonym("Bob"), start) }
            PostgresRefusedAccounts(dataSource).add(gone.userId, start)

            assertFailure { stored(gone) }.isInstanceOf(AccountDeletedException::class)
            assertFailure {
                repo.mutate(
                    group.id,
                ) { it.joinedBy(gone, Pseudonym("X"), start) }
            }.isInstanceOf(AccountDeletedException::class)
            assertFailure { repo.mutate(group.id) { it.signedIn(bob, gone, Pseudonym("X")) } }.isInstanceOf(AccountDeletedException::class)
        }

    @Test
    fun `the proof of a guest lasts as long as their place in a group`() =
        runBlocking<Unit> {
            val bob = guest()
            val group = stored()
            assertFailure { repo.mutate(group.id) { it.joinedBy(GroupPlayer.Guest(SessionId.unheld()), Pseudonym("X"), start) } }
                .isInstanceOf(GuestForgottenException::class)
            repo.mutate(group.id) { it.joinedBy(bob, Pseudonym("Bob"), start) }

            assertFailure { secrets.forget(bob.sessionId) }.isInstanceOf(SQLException::class)
            repo.mutate(group.id) { it.without(it.memberOf(bob)!!.id) }
            secrets.forget(bob.sessionId)
        }

    @Test
    fun `a group read while its last member leaves is the one before`() =
        runBlocking<Unit> {
            val group = stored()
            val reading =
                PostgresFriendGroupRepository(betweenStatements { sql("DELETE FROM friend_groups WHERE id = '${group.id.value}'") })

            assertThat(reading.findByCode(group.code)).isEqualTo(group)
            assertThat(reading.findByCode(group.code)).isNull()
        }

    @Test
    fun `a name comes back as it is written, and a group without members is none`() =
        runBlocking<Unit> {
            val group = stored()
            sql("UPDATE friend_groups SET name = ' Les  cousins ' WHERE id = '${group.id.value}'")
            assertThat(repo.findByCode(group.code)?.name?.value).isEqualTo(" Les  cousins ")

            sql("DELETE FROM friend_group_members WHERE group_id = '${group.id.value}'")
            assertThat(repo.findByCode(group.code)).isNull()
        }

    @Test
    fun `a group written before the memory existed has an empty one`() =
        runBlocking<Unit> {
            val group = stored()
            sql("INSERT INTO friend_groups (id, code, name) VALUES ('${UUID(0, 1)}', 'K7MPQ2XRTH', 'Nous')")
            sql("UPDATE friend_group_members SET group_id = '${UUID(0, 1)}' WHERE group_id = '${group.id.value}'")

            assertThat(repo.findByCode(GroupCode("K7MPQ2XRTH"))?.memory).isEqualTo(GroupMemory())
        }

    private fun sql(statement: String) = dataSource.connection.use { it.createStatement().execute(statement) }

    /** Runs [act] once a group is read and before its members are. */
    private fun betweenStatements(act: () -> Unit): DataSource =
        object : DataSource by dataSource {
            override fun getConnection(): Connection {
                val real = dataSource.connection
                return object : Connection by real {
                    override fun prepareStatement(sql: String) = real.prepareStatement(sql).also { if ("m.group_id" in sql) act() }
                }
            }
        }
}
