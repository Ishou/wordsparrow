package com.bliss.billing.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.PaymentHistory
import com.bliss.billing.application.ports.PaymentStanding
import com.bliss.billing.application.usecases.AbandonedCheckoutSummary
import com.bliss.billing.application.usecases.EraseAbandonedCheckoutAddresses
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.CheckoutConsent
import com.bliss.billing.domain.RenewalNoticeKind
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.test.runTest
import org.flywaydb.core.Flyway
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.Assumptions.assumeTrue
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.TestInstance
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import org.testcontainers.DockerClientFactory
import org.testcontainers.containers.PostgreSQLContainer
import org.testcontainers.utility.DockerImageName
import java.time.Duration
import java.time.Instant
import java.util.UUID

@TestInstance(TestInstance.Lifecycle.PER_CLASS)
class EraseAbandonedCheckoutAddressesPostgresTest {
    private lateinit var pg: PostgreSQLContainer<*>
    private lateinit var dataSource: HikariDataSource

    private val now = Instant.parse("2026-12-30T12:00:00Z")
    private val userId = UUID.randomUUID()
    private var standing: suspend (UUID) -> PaymentStanding = { PaymentStanding.NEVER_TAKEN }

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

    @BeforeEach
    fun reset() {
        standing = { PaymentStanding.NEVER_TAKEN }
        execute("TRUNCATE billing_checkout_consents, billing_subscriptions, billing_outbound_emails, billing_renewal_notices")
    }

    @Test
    fun `an unpaid order loses its address after 30 days and keeps its consent, and a second run finds nothing`() =
        runTest {
            order(userId, daysAgo = 31)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 1, addressesErased = 1))

            assertThat(addressOf(userId)).isEqualTo(null)
            assertThat(PostgresConsentRepository(dataSource).findLatest(userId)).isEqualTo(CONSENT)
            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
        }

    @Test
    fun `an order started 29 days ago keeps its address`() =
        runTest {
            order(userId, daysAgo = 29)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
        }

    @Test
    fun `an older order waits for the last one, then both are erased`() =
        runTest {
            order(userId, daysAgo = 60)
            order(userId, daysAgo = 5)
            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)

            assertThat(run(now.plus(Duration.ofDays(26))).addressesErased).isEqualTo(2)
        }

    @ParameterizedTest
    @EnumSource(SubscriptionStatus::class)
    fun `a player who subscribed keeps every address, whatever the subscription became`(status: SubscriptionStatus) =
        runTest {
            order(userId, daysAgo = 90)
            order(userId, daysAgo = 80)
            subscribe(status)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
        }

    @Test
    fun `once the account is deleted, a legal email or a renewal notice still proves a payment`() =
        runTest {
            val noticed = UUID.randomUUID()
            order(userId, daysAgo = 90)
            order(noticed, daysAgo = 90)
            execute(
                "INSERT INTO billing_outbound_emails (id, user_id, kind, dedupe_key, subject, html_body, text_body, created_at) " +
                    "VALUES (gen_random_uuid(), '$userId', 'contract', 'k', 's', 'h', 't', now())",
            )
            PostgresRenewalNoticeLedger(dataSource).record(noticed, "sub_1", now, RenewalNoticeKind.entries.first(), now)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
            assertThat(addressOf(noticed)).isEqualTo(ADDRESS)
        }

    @Test
    fun `each uncertain case keeps the address and is counted, without stopping the run`() =
        runTest {
            val paid = UUID.randomUUID()
            val payable = UUID.randomUUID()
            val unknown = UUID.randomUUID()
            val unanswered = UUID.randomUUID()
            val kept = listOf(paid, payable, unknown, unanswered)
            (kept + userId).forEach { order(it, daysAgo = 31) }
            standing = {
                when (it) {
                    paid -> PaymentStanding.TAKEN
                    payable -> PaymentStanding.MAY_STILL_BE_TAKEN
                    unknown -> PaymentStanding.UNKNOWN
                    unanswered -> error("provider down")
                    else -> PaymentStanding.NEVER_TAKEN
                }
            }

            assertThat(run()).isEqualTo(
                AbandonedCheckoutSummary(
                    checked = 5,
                    addressesErased = 1,
                    keptPaid = 1,
                    keptPayable = 1,
                    keptUnknown = 1,
                    keptUnanswered = 1,
                ),
            )
            kept.forEach { assertThat(addressOf(it)).isEqualTo(ADDRESS) }
            assertThat(addressOf(userId)).isEqualTo(null)
        }

    @Test
    fun `a payment recorded while the provider answers keeps the address`() =
        runTest {
            order(userId, daysAgo = 31)
            standing = {
                subscribe(SubscriptionStatus.ACTIVE)
                PaymentStanding.NEVER_TAKEN
            }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 1, keptChanged = 1))
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
        }

    @Test
    fun `a payment after the erasure finds the consent on file, and stops any later erasure`() =
        runTest {
            order(userId, daysAgo = 31)
            run()
            subscribe(SubscriptionStatus.ACTIVE)
            order(userId, daysAgo = 0)

            assertThat(PostgresConsentRepository(dataSource).findLatest(userId)).isEqualTo(CONSENT)
            assertThat(run(now.plus(Duration.ofDays(90)))).isEqualTo(AbandonedCheckoutSummary())
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
        }

    @Test
    fun `an order started while the provider answers keeps the address`() =
        runTest {
            order(userId, daysAgo = 31)
            standing = {
                order(userId, daysAgo = 0)
                PaymentStanding.NEVER_TAKEN
            }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 1, keptChanged = 1))
            assertThat(addressOf(userId)).isEqualTo(ADDRESS)
        }

    @Test
    fun `a run stops at its limit and the next ones finish`() =
        runTest {
            repeat(3) { order(UUID.randomUUID(), daysAgo = 31) }

            assertThat(run(limit = 2).addressesErased).isEqualTo(2)
            assertThat(run(limit = 2).addressesErased).isEqualTo(1)
        }

    private suspend fun run(
        at: Instant = now,
        limit: Int = 200,
    ): AbandonedCheckoutSummary {
        val payments =
            object : PaymentHistory {
                override suspend fun standingOf(userId: UUID) = standing(userId)
            }
        return EraseAbandonedCheckoutAddresses(PostgresCheckoutAddressStore(dataSource), payments, Clock { at }, limit).execute()
    }

    private suspend fun order(
        by: UUID,
        daysAgo: Long,
    ) = PostgresConsentRepository(dataSource).record(by, CONSENT, ADDRESS, now.minus(Duration.ofDays(daysAgo)))

    private suspend fun subscribe(status: SubscriptionStatus) =
        PostgresSubscriptionRepository(dataSource)
            .save(Subscription(userId, Tier.of("supporter"), status, BillingSource.MOLLIE, "sub_1", null))

    private suspend fun addressOf(user: UUID): String? = PostgresConsentRepository(dataSource).findLatestEmail(user)

    private fun execute(sql: String) {
        dataSource.connection.use { conn -> conn.createStatement().use { it.execute(sql) } }
    }

    private companion object {
        const val ADDRESS = "player@example.test"
        val CONSENT = CheckoutConsent(cgvAccepted = true, cgvVersion = "1", withdrawalWaiver = true)
    }
}
