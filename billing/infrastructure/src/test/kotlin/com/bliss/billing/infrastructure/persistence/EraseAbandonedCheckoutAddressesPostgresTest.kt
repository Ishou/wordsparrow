package com.bliss.billing.infrastructure.persistence

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.OfferPrice
import com.bliss.billing.application.ports.PaymentHistory
import com.bliss.billing.application.ports.PaymentStanding
import com.bliss.billing.application.ports.ProviderSubscriptionState
import com.bliss.billing.application.ports.SubscriptionOffer
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeEmailSender
import com.bliss.billing.application.testdoubles.RecordingSubscriptionPublisher
import com.bliss.billing.application.testdoubles.SequentialEventIdGenerator
import com.bliss.billing.application.usecases.AbandonedCheckoutSummary
import com.bliss.billing.application.usecases.EraseAbandonedCheckoutAddresses
import com.bliss.billing.application.usecases.IngestOutcome
import com.bliss.billing.application.usecases.IngestProviderEvent
import com.bliss.billing.application.usecases.LegalEmailNotifier
import com.bliss.billing.application.usecases.SubscriberEmailResolver
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.CheckoutConsent
import com.bliss.billing.domain.RenewalNoticeKind
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.delay
import kotlinx.coroutines.runBlocking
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
    private val provider = FakeBillingProvider().apply { defaultCustomerEmail = ADDRESS }
    private val emails = FakeEmailSender()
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
        execute(
            "TRUNCATE billing_checkout_consents, billing_subscriptions, billing_outbound_emails, billing_renewal_notices, billing_processed_events, billing_customers",
        )
    }

    @Test
    fun `an unpaid order is deleted after 30 days, with or without an address, and a second run finds nothing`() =
        runTest {
            val withoutAddress = UUID.randomUUID()
            val withoutOrder = UUID.randomUUID()
            order(userId, daysAgo = 31)
            order(withoutAddress, daysAgo = 31, address = null)
            listOf(userId, withoutOrder).forEach { customer(it, "cst_$it", daysAgo = 31) }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 3, ordersDeleted = 2))

            listOf(userId, withoutOrder).forEach { assertThat(customerOf(it)).isEqualTo(null) }

            assertThat(ordersOf(userId)).isEqualTo(0)
            assertThat(ordersOf(withoutAddress)).isEqualTo(0)
            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
        }

    @Test
    fun `an order started 29 days ago is kept`() =
        runTest {
            order(userId, daysAgo = 29)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(ordersOf(userId)).isEqualTo(1)
        }

    @Test
    fun `an older order waits for the last one, then both are deleted`() =
        runTest {
            order(userId, daysAgo = 60)
            order(userId, daysAgo = 5)
            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(ordersOf(userId)).isEqualTo(2)

            assertThat(run(now.plus(Duration.ofDays(26))).ordersDeleted).isEqualTo(2)
        }

    @Test
    fun `the next order gets a new customer, one for two orders at once`() =
        runTest {
            order(userId, daysAgo = 31)
            customer(userId, "cst_old", daysAgo = 31)
            run()

            val store = PostgresMollieCustomerStore(dataSource)
            val overtaken =
                store.findOrCreate(userId) {
                    assertThat(store.findOrCreate(userId) { "cst_first" }).isEqualTo("cst_first")
                    "cst_second"
                }

            assertThat(overtaken).isEqualTo("cst_first")
        }

    @Test
    fun `an order being written when the deletion starts keeps everything`() =
        runBlocking<Unit> {
            order(userId, daysAgo = 31)
            customer(userId, "cst_1", daysAgo = 31)
            dataSource.connection.use { checkout ->
                checkout.autoCommit = false
                checkout.createStatement().use {
                    it.execute(
                        "INSERT INTO billing_checkout_consents " +
                            "(user_id, cgv_accepted, cgv_version, withdrawal_waiver, accepted_at, created_at) " +
                            "VALUES ('$userId', true, '1', true, '$now', '$now')",
                    )
                }
                val pass = async(Dispatchers.IO) { run() }
                delay(500)
                checkout.commit()

                assertThat(pass.await()).isEqualTo(AbandonedCheckoutSummary(checked = 1, keptChanged = 1))
            }
            assertThat(ordersOf(userId)).isEqualTo(2)
            assertThat(customerOf(userId)).isEqualTo("cst_1")
        }

    @Test
    fun `an order without a customer is deleted, unless one appears meanwhile`() =
        runTest {
            val appeared = UUID.randomUUID()
            listOf(userId, appeared).forEach { order(it, daysAgo = 31) }
            standing = {
                if (it == appeared) customer(it, "cst_1", daysAgo = 31)
                PaymentStanding.NO_CUSTOMER
            }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 2, ordersDeleted = 1, withoutCustomer = 2, keptChanged = 1))
            assertThat(ordersOf(userId)).isEqualTo(0)
            assertThat(ordersOf(appeared) to customerOf(appeared)).isEqualTo(1 to "cst_1")
        }

    @Test
    fun `a player whose orders stay busy is kept, and the run goes on`() =
        runTest {
            repeat(2) { order(UUID.randomUUID(), daysAgo = 31) }
            dataSource.connection.use { busy ->
                busy.autoCommit = false
                var asked = 0
                standing = {
                    if (++asked == 1) {
                        busy.createStatement().use { it.execute("LOCK TABLE billing_checkout_consents IN ROW EXCLUSIVE MODE") }
                    } else {
                        busy.rollback()
                    }
                    PaymentStanding.NEVER_TAKEN
                }

                assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 2, ordersDeleted = 1, keptChanged = 1))
            }
        }

    @ParameterizedTest
    @EnumSource(SubscriptionStatus::class)
    fun `a player who subscribed keeps every order, whatever the subscription became`(status: SubscriptionStatus) =
        runTest {
            order(userId, daysAgo = 90)
            order(userId, daysAgo = 80)
            customer(userId, "cst_1", daysAgo = 90)
            subscribe(status)

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary())
            assertThat(customerOf(userId)).isEqualTo("cst_1")
            assertThat(ordersOf(userId)).isEqualTo(2)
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
            assertThat(ordersOf(userId)).isEqualTo(1)
            assertThat(ordersOf(noticed)).isEqualTo(1)
        }

    @Test
    fun `each uncertain case keeps the order and is counted, without stopping the run`() =
        runTest {
            val paid = UUID.randomUUID()
            val payable = UUID.randomUUID()
            val unknown = UUID.randomUUID()
            val unanswered = UUID.randomUUID()
            val kept = listOf(paid, payable, unknown, unanswered)
            (kept + userId).forEach { order(it, daysAgo = 31) }
            kept.forEach { customer(it, "cst_$it", daysAgo = 31) }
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
                    ordersDeleted = 1,
                    keptPaid = 1,
                    keptPayable = 1,
                    keptUnknown = 1,
                    keptUnanswered = 1,
                ),
            )
            kept.forEach { assertThat(ordersOf(it) to customerOf(it)).isEqualTo(1 to "cst_$it") }
            assertThat(ordersOf(userId)).isEqualTo(0)
        }

    @Test
    fun `a payment recorded while the provider answers keeps the order`() =
        runTest {
            order(userId, daysAgo = 31)
            standing = {
                subscribe(SubscriptionStatus.ACTIVE)
                PaymentStanding.NEVER_TAKEN
            }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 1, keptChanged = 1))
            assertThat(ordersOf(userId)).isEqualTo(1)
        }

    @Test
    fun `a late callback about a deleted order opens nothing, however often it comes`() =
        runTest {
            order(userId, daysAgo = 31)
            run()
            provider.seed(payment(SubscriptionStatus.EXPIRED))

            repeat(2) { assertThat(ingest().execute(PAYMENT)).isEqualTo(IngestOutcome.Ignored) }
            assertThat(PostgresSubscriptionRepository(dataSource).findByUserId(userId)).isEqualTo(null)
        }

    @Test
    fun `a payment taken after all opens one subscription and sends the contract to the address the provider holds`() =
        runTest {
            order(userId, daysAgo = 31)
            run()
            provider.seed(payment(SubscriptionStatus.ACTIVE))
            provider.subscriptionToCreate = payment(SubscriptionStatus.ACTIVE).copy(externalRef = "cst:sub", cadence = Cadence.MONTHLY)

            assertThat(ingest().execute(PAYMENT)).isInstanceOf(IngestOutcome.Applied::class)
            assertThat(ingest().execute(PAYMENT)).isEqualTo(IngestOutcome.Unchanged)

            assertThat(emails.sent.map { it.to }).isEqualTo(listOf(ADDRESS))
            order(userId, daysAgo = 0)
            assertThat(run(now.plus(Duration.ofDays(90)))).isEqualTo(AbandonedCheckoutSummary())
            assertThat(ordersOf(userId)).isEqualTo(1)
        }

    @Test
    fun `an order started while the provider answers keeps the order`() =
        runTest {
            order(userId, daysAgo = 31)
            standing = {
                order(userId, daysAgo = 0)
                PaymentStanding.NEVER_TAKEN
            }

            assertThat(run()).isEqualTo(AbandonedCheckoutSummary(checked = 1, keptChanged = 1))
            assertThat(ordersOf(userId)).isEqualTo(2)
        }

    @Test
    fun `a run stops at its limit and the next ones finish`() =
        runTest {
            repeat(3) { order(UUID.randomUUID(), daysAgo = 31) }

            assertThat(run(limit = 2).ordersDeleted).isEqualTo(2)
            assertThat(run(limit = 2).ordersDeleted).isEqualTo(1)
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
        address: String? = ADDRESS,
    ) = PostgresConsentRepository(dataSource).record(by, CONSENT, address, now.minus(Duration.ofDays(daysAgo)))

    private suspend fun customer(
        user: UUID,
        id: String,
        daysAgo: Long,
    ) = PostgresMollieCustomerStore(dataSource) { now.minus(Duration.ofDays(daysAgo)) }.findOrCreate(user) { id }

    private suspend fun customerOf(user: UUID) = PostgresMollieCustomerStore(dataSource).findCustomerId(user)

    private suspend fun subscribe(status: SubscriptionStatus) =
        PostgresSubscriptionRepository(dataSource)
            .save(Subscription(userId, Tier.of("supporter"), status, BillingSource.MOLLIE, "sub_1", null))

    private fun payment(status: SubscriptionStatus) =
        ProviderSubscriptionState(PAYMENT, userId, Tier.of("supporter"), status, BillingSource.MOLLIE, periodEnd = null)

    private fun ingest(): IngestProviderEvent {
        val consents = PostgresConsentRepository(dataSource)
        val offer = SubscriptionOffer(mapOf(Cadence.MONTHLY to OfferPrice(200, "EUR")))
        val outbox = PostgresOutboundEmailStore(dataSource)
        return IngestProviderEvent(
            provider,
            PostgresSubscriptionRepository(dataSource),
            RecordingSubscriptionPublisher(),
            PostgresProcessedEventLedger(dataSource),
            Clock { now },
            SequentialEventIdGenerator(),
            LegalEmailNotifier(outbox, emails, SubscriberEmailResolver(consents, provider), consents, offer, Clock { now }),
        )
    }

    private fun ordersOf(user: UUID): Int =
        dataSource.connection.use { conn ->
            conn.createStatement().use { stmt ->
                stmt.executeQuery("SELECT count(*) FROM billing_checkout_consents WHERE user_id = '$user'").use { rs ->
                    rs.next()
                    rs.getInt(1)
                }
            }
        }

    private fun execute(sql: String) {
        dataSource.connection.use { conn -> conn.createStatement().use { it.execute(sql) } }
    }

    private companion object {
        const val PAYMENT = "tr_1"
        const val ADDRESS = "player@example.test"
        val CONSENT = CheckoutConsent(cgvAccepted = true, cgvVersion = "1", withdrawalWaiver = true)
    }
}
