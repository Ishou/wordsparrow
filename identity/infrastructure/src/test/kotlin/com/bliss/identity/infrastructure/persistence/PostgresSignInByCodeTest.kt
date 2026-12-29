package com.bliss.identity.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import com.bliss.identity.application.ports.EmailOtpChallengeRepository
import com.bliss.identity.application.usecases.VerifyEmailOtpCommand
import com.bliss.identity.application.usecases.VerifyEmailOtpError
import com.bliss.identity.application.usecases.VerifyEmailOtpUseCase
import com.bliss.identity.domain.auth.ChallengeId
import com.bliss.identity.domain.auth.EmailOtpChallenge
import com.bliss.identity.domain.provider.Provider
import com.bliss.identity.domain.provider.Subject
import com.bliss.identity.domain.provider.UserProvider
import com.bliss.identity.domain.user.DisplayName
import com.bliss.identity.domain.user.EmailAddress
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId
import com.bliss.identity.infrastructure.id.UuidV7IdGenerator
import com.bliss.identity.infrastructure.testdoubles.FakeTokenHasher
import com.bliss.identity.infrastructure.testdoubles.FixedClock
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.runBlocking
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.AfterEach
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.time.Instant
import java.util.UUID
import java.util.concurrent.CyclicBarrier
import java.util.concurrent.TimeUnit

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class PostgresSignInByCodeTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource

    private val now: Instant = Instant.parse("2026-07-04T12:00:00Z")
    private val address = "alice@example.com"
    private val hasher = FakeTokenHasher()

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
    }

    @AfterAll
    fun stopPostgres() {
        if (::dataSource.isInitialized) dataSource.close()
        if (::pg.isInitialized) pg.stop()
    }

    @AfterEach
    fun truncate() {
        if (!::dataSource.isInitialized) return
        dataSource.connection.use { conn ->
            conn.createStatement().use { it.execute("TRUNCATE identity_users, identity_email_otp_challenges CASCADE") }
        }
    }

    @Test
    fun `a code entered twice at once signs in once, on one account`() {
        val results = verifyAtOnce(listOf("123456", "123456"))

        assertThat(results.mapNotNull { it.getOrNull() }).hasSize(1)
        assertThat(results.mapNotNull { it.exceptionOrNull() }.map { it is VerifyEmailOtpError }).containsExactly(true)
        assertThat(listOf("identity_users", "identity_user_providers", "identity_sessions").map(::rows)).containsExactly(1, 1, 1)
    }

    @Test
    fun `attempts made at once are all counted`() {
        val results = verifyAtOnce(List(8) { "00000$it" })

        assertThat(results.count { it.exceptionOrNull() is VerifyEmailOtpError.CodeMismatch }).isEqualTo(EmailOtpChallenge.MAX_ATTEMPTS)
        assertThat(results.count { it.exceptionOrNull() is VerifyEmailOtpError.Locked }).isEqualTo(3)
    }

    @Test
    fun `an address linked in the meantime keeps its account, and no other is created`() =
        runBlocking {
            val linker = PostgresAccountLinker(dataSource)
            val first = account()
            val second = account()

            assertThat(linker.link(linkOf(first), first)).isEqualTo(first.id)
            assertThat(linker.link(linkOf(second), second)).isEqualTo(first.id)

            assertThat(rows("identity_users")).isEqualTo(1)
        }

    /** Every request has read the challenge before any of them goes on. */
    private fun verifyAtOnce(codes: List<String>): List<Result<Any>> =
        runBlocking {
            val stored = PostgresEmailOtpChallengeRepository(dataSource)
            stored.create(
                EmailOtpChallenge(
                    id = ChallengeId(UUID.randomUUID()),
                    email = EmailAddress.of(address),
                    codeHash = hasher.hash("123456"),
                    bindingHash = hasher.hash("secret"),
                    attempts = 0,
                    accountExisted = false,
                    createdAt = now.minusSeconds(60),
                    expiresAt = now.plusSeconds(540),
                    consumedAt = null,
                ),
            )
            val allRead = CyclicBarrier(codes.size)
            val challenges =
                object : EmailOtpChallengeRepository by stored {
                    override suspend fun findActiveByEmail(
                        email: EmailAddress,
                        now: Instant,
                    ) = stored.findActiveByEmail(email, now).also { allRead.await(10, TimeUnit.SECONDS) }
                }
            val verify =
                VerifyEmailOtpUseCase(
                    challenges = challenges,
                    hasher = hasher,
                    users = PostgresUserRepository(dataSource),
                    userProviders = PostgresUserProviderRepository(dataSource),
                    accountLinker = PostgresAccountLinker(dataSource),
                    sessions = PostgresSessionRepository(dataSource),
                    idGenerator = UuidV7IdGenerator(),
                    clock = FixedClock(now),
                )
            codes
                .map { code -> async(Dispatchers.IO) { runCatching { verify.execute(VerifyEmailOtpCommand(address, code, "secret")) } } }
                .awaitAll()
        }

    private fun account() = User(UserId(UUID.randomUUID()), DisplayName.of("Joueur"), now, now, email = address)

    private fun linkOf(user: User) = UserProvider(user.id, Provider.EMAIL, Subject.of(address), address, now)

    private fun rows(table: String): Int =
        dataSource.connection.use { conn ->
            conn.createStatement().use { stmt ->
                stmt.executeQuery("SELECT count(*) FROM $table").use {
                    it.next()
                    it.getInt(1)
                }
            }
        }
}
