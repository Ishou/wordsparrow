package com.bliss.billing.worker

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import com.bliss.billing.application.ports.CheckoutAddressStore
import com.bliss.billing.application.ports.OutboundEmailRecord
import com.bliss.billing.application.ports.PaymentHistory
import com.bliss.billing.application.ports.PaymentStanding
import com.bliss.billing.application.ports.ProviderSubscriptionRef
import com.bliss.billing.application.ports.ProviderSubscriptionState
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeConsentRepository
import com.bliss.billing.application.testdoubles.FakeEmailSender
import com.bliss.billing.application.testdoubles.FakeSubscriptionRepository
import com.bliss.billing.application.testdoubles.FixedClock
import com.bliss.billing.application.testdoubles.InMemoryOutboundEmailStore
import com.bliss.billing.application.testdoubles.InMemoryRenewalNoticeLedger
import com.bliss.billing.application.testdoubles.RecordingContractConfirmationNotifier
import com.bliss.billing.application.usecases.DeletionReplaySummary
import com.bliss.billing.application.usecases.ReconcileSubscriptions
import com.bliss.billing.application.usecases.SubscriberEmailResolver
import com.bliss.billing.domain.BillingSource
import com.bliss.billing.domain.Cadence
import com.bliss.billing.domain.ChatelWindow
import com.bliss.billing.domain.OutboundEmailKind
import com.bliss.billing.domain.OutboundEmailStatus
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.UUID

class MainTest {
    private val provider = FakeBillingProvider()
    private val repository = FakeSubscriptionRepository()
    private val clock = FixedClock(Instant.parse("2026-06-29T12:00:00Z"))
    private val orphanUser = UUID.randomUUID()

    @Test
    fun `reconcileAndExit cancels an ended subscription and returns success`() =
        runTest {
            val ended = SubscriptionStatus.PENDING_CANCELLATION
            repository.save(Subscription(orphanUser, Tier.of("supporter"), ended, BillingSource.MOLLIE, "sub_ended", null))
            provider.activeSubscriptions.add(ProviderSubscriptionRef(externalRef = "sub_ended", userId = orphanUser))

            val exit = reconcileAndExit(ReconcileSubscriptions(provider, repository, clock)) { DeletionReplaySummary() }

            assertThat(exit).isEqualTo(0)
            assertThat(provider.cancelCalls).containsExactly("sub_ended")
        }

    @Test
    fun `eraseAbandonedCheckoutsAndExit stops after five refusals in a row and fails when nobody got an answer`() {
        val addresses = InMemoryAddresses(users = 8)
        var asked = 0

        val exit = eraseAbandonedCheckoutsAndExit(addresses, paymentHistory { error("refused ${++asked}") }, clock)

        assertThat(exit).isEqualTo(1)
        assertThat(asked).isEqualTo(5)
        assertThat(addresses.erased).isEqualTo(0)
    }

    @Test
    fun `eraseAbandonedCheckoutsAndExit fails when the only other users have nothing at the provider`() {
        var asked = 0
        val payments = paymentHistory { if (++asked == 1) PaymentStanding.UNKNOWN else error("refused") }

        assertThat(eraseAbandonedCheckoutsAndExit(InMemoryAddresses(users = 2), payments, clock)).isEqualTo(1)
    }

    @Test
    fun `eraseAbandonedCheckoutsAndExit succeeds with nobody to check, and with scattered refusals`() {
        val addresses = InMemoryAddresses(users = 9)
        var asked = 0
        val oneInThree = paymentHistory { if (++asked % 3 == 0) PaymentStanding.NEVER_TAKEN else error("refused") }

        assertThat(eraseAbandonedCheckoutsAndExit(InMemoryAddresses(users = 0), oneInThree, clock)).isEqualTo(0)
        assertThat(eraseAbandonedCheckoutsAndExit(addresses, oneInThree, clock)).isEqualTo(0)
        assertThat(addresses.erased).isEqualTo(3)
    }

    @Test
    fun `eraseAbandonedCheckoutsAndExit fails when the provider refused every question, players without a customer aside`() {
        var asked = 0
        val payments = paymentHistory { if (++asked % 2 == 0) PaymentStanding.NO_CUSTOMER else error("refused") }

        assertThat(eraseAbandonedCheckoutsAndExit(InMemoryAddresses(users = 12), payments, clock)).isEqualTo(1)
        assertThat(asked).isEqualTo(9)
    }

    private fun paymentHistory(answer: () -> PaymentStanding) =
        object : PaymentHistory {
            override suspend fun standingOf(userId: UUID) = answer()
        }

    private class InMemoryAddresses(
        private val users: Int,
    ) : CheckoutAddressStore {
        var erased = 0

        override suspend fun findUnpaid(
            startedBy: Instant,
            limit: Int,
        ) = List(users) { UUID.randomUUID() }

        override suspend fun eraseIfStillUnpaid(
            userId: UUID,
            startedBy: Instant,
            withoutCustomer: Boolean,
        ) = 1.also { erased++ }
    }

    @Test
    fun `reconcileAndExit returns success on an empty provider`() {
        val exit = reconcileAndExit(ReconcileSubscriptions(provider, repository, clock)) { DeletionReplaySummary() }

        assertThat(exit).isEqualTo(0)
    }

    @Test
    fun `sendRenewalNoticesAndExit sends the notice for an in-window annual sub and returns success`() =
        runTest {
            val userId = UUID.randomUUID()
            val periodEnd = clock.now().plus(Duration.ofDays(38))
            repository.save(
                Subscription(
                    userId = userId,
                    tier = Tier.of("supporter"),
                    status = SubscriptionStatus.ACTIVE,
                    source = BillingSource.MOLLIE,
                    externalRef = "sub_annual",
                    periodEnd = periodEnd,
                ),
            )
            provider.seed(
                ProviderSubscriptionState(
                    externalRef = "sub_annual",
                    userId = userId,
                    tier = Tier.of("supporter"),
                    status = SubscriptionStatus.ACTIVE,
                    source = BillingSource.MOLLIE,
                    periodEnd = periodEnd,
                    cadence = Cadence.YEARLY,
                ),
            )
            val notifier = RecordingContractConfirmationNotifier()

            val exit =
                sendRenewalNoticesAndExit(repository, provider, notifier, InMemoryRenewalNoticeLedger(), clock, ChatelWindow.DEFAULT)

            assertThat(exit).isEqualTo(0)
            assertThat(notifier.preRenewalNotices).hasSize(1)
        }

    @Test
    fun `drainEmailOutboxAndExit delivers a due pending row and returns success`() =
        runTest {
            val store = InMemoryOutboundEmailStore()
            val sender = FakeEmailSender()
            val consents = FakeConsentRepository()
            provider.setCustomerEmail(userId = orphanUser, email = "joueuse@example.com")
            store.enqueue(
                OutboundEmailRecord(
                    id = UUID.randomUUID(),
                    userId = orphanUser,
                    kind = OutboundEmailKind.CONTRACT,
                    dedupeKey = "contract:$orphanUser:1",
                    subject = "Sujet",
                    htmlBody = "<p>corps</p>",
                    textBody = "corps",
                    status = OutboundEmailStatus.PENDING,
                    attempts = 0,
                    nextAttemptAt = clock.now(),
                    lastError = null,
                    createdAt = clock.now(),
                    sentAt = null,
                ),
            )

            val exit = drainEmailOutboxAndExit(store, sender, SubscriberEmailResolver(consents, provider), clock)

            assertThat(exit).isEqualTo(0)
            assertThat(sender.sent).hasSize(1)
            assertThat(store.rows.single().status).isEqualTo(OutboundEmailStatus.SENT)
        }

    @Test
    fun `drainEmailOutboxAndExit returns success with an empty outbox`() =
        runTest {
            val exit =
                drainEmailOutboxAndExit(
                    InMemoryOutboundEmailStore(),
                    FakeEmailSender(),
                    SubscriberEmailResolver(FakeConsentRepository(), provider),
                    clock,
                )

            assertThat(exit).isEqualTo(0)
        }

    @Test
    fun `resolveBrevoConfig is null when email is disabled`() {
        assertThat(resolveBrevoConfig { null }).isEqualTo(null)
    }

    @Test
    fun `resolveBrevoConfig fails fast when email is enabled without a key`() {
        val env = mapOf("BILLING_EMAIL_ENABLED" to "true").let { m -> { k: String -> m[k] } }
        val result = runCatching { resolveBrevoConfig(env) }
        assertThat(result.exceptionOrNull()?.message ?: "").contains("BREVO_API_KEY")
    }

    @Test
    fun `resolveBrevoConfig builds the config with sender defaults when the key is present`() {
        val env =
            mapOf(
                "BILLING_EMAIL_ENABLED" to "true",
                "BREVO_API_KEY" to "xkeysib-test",
            ).let { m -> { k: String -> m[k] } }
        val config = resolveBrevoConfig(env)
        assertThat(config?.apiKey ?: "").isEqualTo("xkeysib-test")
        assertThat(config?.senderEmail ?: "").isEqualTo("abonnement@wordsparrow.io")
    }

    @Test
    fun `sendRenewalNoticesAndExit returns success with nothing to send`() =
        runTest {
            val exit =
                sendRenewalNoticesAndExit(
                    repository,
                    provider,
                    RecordingContractConfirmationNotifier(),
                    InMemoryRenewalNoticeLedger(),
                    clock,
                    ChatelWindow.DEFAULT,
                )

            assertThat(exit).isEqualTo(0)
        }

    @Test
    fun `sendRenewalNoticesAndExit restores a missing period end`() =
        runTest {
            val periodEnd = clock.now().plus(Duration.ofDays(12))
            val premium = Tier.of("supporter")
            val active = SubscriptionStatus.ACTIVE
            repository.save(Subscription(orphanUser, premium, active, BillingSource.MOLLIE, "sub_monthly", null))
            provider.seed(ProviderSubscriptionState("sub_monthly", orphanUser, premium, active, BillingSource.MOLLIE, periodEnd))
            val notifier = RecordingContractConfirmationNotifier()

            sendRenewalNoticesAndExit(repository, provider, notifier, InMemoryRenewalNoticeLedger(), clock, ChatelWindow.DEFAULT)

            assertThat(repository.findByUserId(orphanUser)?.periodEnd).isEqualTo(periodEnd)
            assertThat(notifier.renewalReceipts).hasSize(0)
        }
}
