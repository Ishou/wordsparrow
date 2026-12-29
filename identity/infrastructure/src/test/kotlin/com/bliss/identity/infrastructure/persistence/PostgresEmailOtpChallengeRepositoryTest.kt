package com.bliss.identity.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.identity.domain.auth.ChallengeId
import com.bliss.identity.domain.auth.EmailOtpChallenge
import com.bliss.identity.domain.user.EmailAddress
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.test.runTest
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.AfterEach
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
class PostgresEmailOtpChallengeRepositoryTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource
    private lateinit var repo: PostgresEmailOtpChallengeRepository

    private val now: Instant = Instant.parse("2026-07-03T12:00:00Z")
    private val alice = EmailAddress.of("alice@example.com")
    private val bob = EmailAddress.of("bob@example.com")

    private fun challenge(
        email: EmailAddress = alice,
        id: UUID = UUID.randomUUID(),
        codeHash: String = "codehash",
        bindingHash: String = "bindinghash",
        attempts: Int = 0,
        createdAt: Instant = now,
        expiresAt: Instant = now.plusSeconds(600),
        consumedAt: Instant? = null,
        accountExisted: Boolean = false,
    ): EmailOtpChallenge =
        EmailOtpChallenge(
            id = ChallengeId(id),
            email = email,
            codeHash = codeHash,
            bindingHash = bindingHash,
            attempts = attempts,
            accountExisted = accountExisted,
            createdAt = createdAt,
            expiresAt = expiresAt,
            consumedAt = consumedAt,
        )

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
            .table("flyway_schema_history_identity")
            .locations("classpath:db/migration")
            .load()
            .migrate()
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @BeforeEach
    fun freshRepo() {
        if (!::dataSource.isInitialized) return
        repo = PostgresEmailOtpChallengeRepository(dataSource)
    }

    @AfterEach
    fun truncate() {
        if (::dataSource.isInitialized) {
            dataSource.connection.use { conn ->
                conn.prepareStatement("TRUNCATE identity_email_otp_challenges").use { it.executeUpdate() }
            }
        }
    }

    @Test
    fun `findActiveByEmail returns null when empty`() =
        runTest {
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `create then findActiveByEmail round-trips`() =
        runTest {
            val c = challenge(attempts = 2, consumedAt = null)
            repo.create(c)
            assertThat(repo.findActiveByEmail(alice, now)).isEqualTo(c)
        }

    @Test
    fun `findActiveByEmail returns the newest active challenge`() =
        runTest {
            val older = challenge(createdAt = now.minusSeconds(120))
            val newer = challenge(createdAt = now.minusSeconds(10))
            repo.create(older)
            repo.create(newer)
            assertThat(repo.findActiveByEmail(alice, now)).isEqualTo(newer)
        }

    @Test
    fun `findActiveByEmail excludes expired challenges`() =
        runTest {
            repo.create(challenge(expiresAt = now.minusSeconds(1)))
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `findActiveByEmail treats the expiry boundary as expired`() =
        runTest {
            repo.create(challenge(expiresAt = now))
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `findActiveByEmail excludes consumed challenges`() =
        runTest {
            repo.create(challenge(consumedAt = now.minusSeconds(5)))
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `findActiveByEmail is scoped to the requested email`() =
        runTest {
            repo.create(challenge(email = bob))
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `countCreatedSince counts only rows at or after the boundary for the email`() =
        runTest {
            repo.create(challenge(createdAt = now.minusSeconds(30)))
            repo.create(challenge(createdAt = now.minusSeconds(90)))
            repo.create(challenge(email = bob, createdAt = now.minusSeconds(30)))
            assertThat(repo.countCreatedSince(alice, now.minusSeconds(60))).isEqualTo(1)
        }

    @Test
    fun `countAllCreatedSince counts rows at or after the boundary across all emails`() =
        runTest {
            repo.create(challenge(email = alice, createdAt = now.minusSeconds(30)))
            repo.create(challenge(email = bob, createdAt = now.minusSeconds(30)))
            repo.create(challenge(email = alice, createdAt = now.minusSeconds(90)))
            assertThat(repo.countAllCreatedSince(now.minusSeconds(60))).isEqualTo(2)
        }

    @Test
    fun `create then findActiveByEmail preserves accountExisted`() =
        runTest {
            val registered = challenge(accountExisted = true)
            repo.create(registered)
            assertThat(repo.findActiveByEmail(alice, now)).isEqualTo(registered)
        }

    @Test
    fun `countNewAccountCreatedSince counts only new-account rows since the boundary`() =
        runTest {
            repo.create(challenge(email = alice, accountExisted = false, createdAt = now))
            repo.create(challenge(email = bob, accountExisted = false, createdAt = now))
            repo.create(challenge(email = alice, accountExisted = true, createdAt = now))
            repo.create(challenge(email = bob, accountExisted = false, createdAt = now.minusSeconds(90)))
            assertThat(repo.countNewAccountCreatedSince(now.minusSeconds(1))).isEqualTo(2)
        }

    @Test
    fun `countNewAccountCreatedSince treats a pre-migration NULL row as not-counted`() =
        runTest {
            dataSource.connection.use { conn ->
                conn
                    .prepareStatement(
                        "INSERT INTO identity_email_otp_challenges " +
                            "(challenge_id, email, code_hash, binding_hash, attempts, created_at, expires_at) " +
                            "VALUES (?, ?, 'h', 'h', 0, ?, ?)",
                    ).use { stmt ->
                        stmt.setObject(1, UUID.randomUUID())
                        stmt.setString(2, alice.value)
                        stmt.setObject(3, now.atOffset(java.time.ZoneOffset.UTC))
                        stmt.setObject(4, now.plusSeconds(600).atOffset(java.time.ZoneOffset.UTC))
                        stmt.executeUpdate()
                    }
            }
            assertThat(repo.countNewAccountCreatedSince(now.minusSeconds(1))).isEqualTo(0)
        }

    @Test
    fun `latestCreatedAt returns the most recent creation for the email`() =
        runTest {
            repo.create(challenge(createdAt = now.minusSeconds(120)))
            repo.create(challenge(createdAt = now.minusSeconds(15)))
            assertThat(repo.latestCreatedAt(alice)).isEqualTo(now.minusSeconds(15))
        }

    @Test
    fun `latestCreatedAt returns null for an email with no challenges`() =
        runTest {
            assertThat(repo.latestCreatedAt(alice)).isNull()
        }

    @Test
    fun `a challenge is consumed once and stays so`() =
        runTest {
            val c = challenge()
            repo.create(c)
            assertThat(repo.consume(c.id, now)).isTrue()
            assertThat(repo.consume(c.id, now)).isFalse()
            assertThat(repo.takeAttempt(c.id)).isFalse()
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
        }

    @Test
    fun `attempts are counted up to the cap`() =
        runTest {
            val c = challenge(attempts = EmailOtpChallenge.MAX_ATTEMPTS - 1)
            repo.create(c)
            assertThat(repo.takeAttempt(c.id)).isTrue()
            assertThat(repo.takeAttempt(c.id)).isFalse()
            assertThat(repo.findActiveByEmail(alice, now)?.attempts).isEqualTo(EmailOtpChallenge.MAX_ATTEMPTS)
        }

    @Test
    fun `deleteCreatedBefore removes only the challenges older than the limit`() =
        runTest {
            repo.create(challenge(id = UUID.randomUUID(), createdAt = now.minusSeconds(61)))
            repo.create(challenge(id = UUID.randomUUID(), createdAt = now.minusSeconds(60)))
            assertThat(repo.deleteCreatedBefore(now.minusSeconds(60))).isEqualTo(1)
            assertThat(repo.countAllCreatedSince(now.minusSeconds(600))).isEqualTo(1)
        }

    @Test
    fun `forget drops the address and keeps the challenge in the budgets`() =
        runTest {
            repo.create(challenge(id = UUID.randomUUID()))
            repo.create(challenge(id = UUID.randomUUID(), email = bob))
            repo.forget(alice)
            assertThat(repo.countCreatedSince(alice, now.minusSeconds(600))).isEqualTo(0)
            assertThat(repo.findActiveByEmail(alice, now)).isNull()
            assertThat(repo.countCreatedSince(bob, now.minusSeconds(600))).isEqualTo(1)
            assertThat(repo.countAllCreatedSince(now.minusSeconds(600))).isEqualTo(2)
        }
}
