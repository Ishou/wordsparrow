package com.bliss.billing.application.usecases

import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNull
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeSubscriptionRepository
import com.bliss.billing.application.testdoubles.FixedClock
import com.bliss.billing.application.testdoubles.InMemoryProcessedEventLedger
import com.bliss.billing.application.testdoubles.RecordingContractConfirmationNotifier
import com.bliss.billing.application.testdoubles.RecordingSubscriptionPublisher
import com.bliss.billing.application.testdoubles.SequentialEventIdGenerator
import com.bliss.billing.domain.SubscriptionStatus
import com.bliss.billing.domain.Tier
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class IngestProviderEventTest {
    private val provider = FakeBillingProvider()
    private val repository = FakeSubscriptionRepository()
    private val publisher = RecordingSubscriptionPublisher()
    private val ledger = InMemoryProcessedEventLedger()
    private val clock = FixedClock(FIXED_NOW)
    private val eventIds = SequentialEventIdGenerator()
    private val notifier = RecordingContractConfirmationNotifier()
    private val useCase = IngestProviderEvent(provider, repository, publisher, ledger, clock, eventIds, notifier)

    private val userId = UUID.randomUUID()
    private val subscriptionRef = "cust_x:sub_1"

    private fun seedFirstPayment(
        paymentRef: String = "tr_1",
        tier: Tier = Tier.of("supporter"),
    ) {
        provider.seed(providerState(userId, externalRef = paymentRef, tier = tier, periodEnd = null))
        provider.subscriptionToCreate = providerState(userId, externalRef = subscriptionRef, tier = tier)
    }

    @Test
    fun `creates the recurring subscription on a paid first payment`() =
        runTest {
            seedFirstPayment()

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            assertThat(provider.createSubscriptionCalls).hasSize(1)
            assertThat(provider.createSubscriptionCalls.single().second).isEqualTo("tr_1")
            val stored = repository.findByUserId(userId)!!
            assertThat(stored.externalRef).isEqualTo(subscriptionRef)
            assertThat(stored.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(stored.periodEnd).isEqualTo(PERIOD_END)
            assertThat(publisher.events).hasSize(1)
            assertThat(publisher.events.single().changedAt).isEqualTo(FIXED_NOW)
        }

    @Test
    fun `stamps a fresh event id on each emission`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            assertThat(publisher.events.single().eventId).isEqualTo(eventIds.minted.single())
        }

    @Test
    fun `redelivered first payment webhook creates exactly one subscription and publishes once`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
            assertThat(provider.createSubscriptionCalls).hasSize(1)
            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `does not emit when a concurrent sibling already recorded the ledger`() =
        runTest {
            seedFirstPayment()
            ledger.recordIfAbsent("tr_1")

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
            assertThat(publisher.events).isEmpty()
        }

    @Test
    fun `retries subscription creation after a transient provider failure`() =
        runTest {
            seedFirstPayment()
            provider.failCreateSubscriptionOnce = true

            runCatching { useCase.execute("tr_1") }

            // Ledger unclaimed after failure: retry can re-enter createFromFirstPayment
            assertThat(repository.findByUserId(userId)).isNull()
            assertThat(publisher.events).isEmpty()

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            assertThat(repository.findByUserId(userId)?.externalRef).isEqualTo(subscriptionRef)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `a replayed first payment never opens a second subscription once the first one ended`() =
        runTest {
            for (ended in listOf(SubscriptionStatus.EXPIRED, SubscriptionStatus.CANCELED, null)) {
                val paymentRef = "tr_$ended"
                seedFirstPayment(paymentRef)
                useCase.execute(paymentRef)
                val created = provider.createSubscriptionCalls.size
                repository.delete(userId)
                ended?.let { repository.save(subscription(userId = userId, externalRef = subscriptionRef, status = it)) }

                val outcome = useCase.execute(paymentRef)

                assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
                assertThat(provider.createSubscriptionCalls).hasSize(created)
                assertThat(repository.findByUserId(userId)?.status).isEqualTo(ended)
            }
        }

    @Test
    fun `a new first payment after the end of a subscription opens a new one`() =
        runTest {
            seedFirstPayment("tr_1")
            useCase.execute("tr_1")
            repository.save(subscription(userId = userId, externalRef = subscriptionRef, status = SubscriptionStatus.EXPIRED))
            provider.seed(providerState(userId, externalRef = "tr_2", periodEnd = null))
            provider.subscriptionToCreate = providerState(userId, externalRef = "cust_x:sub_2")

            val outcome = useCase.execute("tr_2")

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            val stored = repository.findByUserId(userId)!!
            assertThat(stored.externalRef).isEqualTo("cust_x:sub_2")
            assertThat(stored.status).isEqualTo(SubscriptionStatus.ACTIVE)
            assertThat(notifier.contractConfirmations).hasSize(2)
        }

    @Test
    fun `a failed save leaves the first payment replayable`() =
        runTest {
            seedFirstPayment()
            repository.failSaveOnce = true

            assertThat(runCatching { useCase.execute("tr_1") }.isFailure).isEqualTo(true)
            assertThat(useCase.execute("tr_1")).isInstanceOf(IngestOutcome.Applied::class)

            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `two overlapping deliveries announce the subscription once`() =
        runTest {
            seedFirstPayment()
            provider.duringCreateSubscription = { useCase.execute("tr_1") }

            useCase.execute("tr_1")

            // Both ask for the same payment; the provider contract returns one subscription for them.
            assertThat(provider.createSubscriptionCalls.map { it.second }.distinct()).hasSize(1)
            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(publisher.events).hasSize(1)
            assertThat(notifier.contractConfirmations).hasSize(1)
        }

    private suspend fun seedPaidAgain(periodEnd: Instant?) {
        val pending = SubscriptionStatus.PENDING_CANCELLATION
        repository.save(subscription(userId = userId, externalRef = "cust_x:sub_old", status = pending, periodEnd = periodEnd))
        seedFirstPayment("tr_2")
    }

    @Test
    fun `a payment opens a subscription while the previous one still waits to end`() =
        runTest {
            for (previousEnd in listOf(FIXED_NOW.minusSeconds(1), FIXED_NOW.plusSeconds(86_400), null)) {
                ledger.recorded.clear()
                seedPaidAgain(previousEnd)
                val announced = publisher.events.size

                val outcome = useCase.execute("tr_2")

                assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
                val stored = repository.findByUserId(userId)!!
                assertThat(stored.externalRef).isEqualTo(subscriptionRef)
                assertThat(stored.status).isEqualTo(SubscriptionStatus.ACTIVE)
                assertThat(provider.lastPaidUntil).isEqualTo(previousEnd)
                assertThat(provider.cancelCalls.last()).isEqualTo("cust_x:sub_old")
                assertThat(publisher.events).hasSize(announced + 1)
                assertThat(useCase.execute("tr_2")).isEqualTo(IngestOutcome.Unchanged)
            }
        }

    @Test
    fun `a missing previous end is read from the provider so no period is paid twice`() =
        runTest {
            seedPaidAgain(periodEnd = null)
            provider.seed(providerState(userId, externalRef = "cust_x:sub_old", status = SubscriptionStatus.CANCELED))

            useCase.execute("tr_2")

            assertThat(provider.lastPaidUntil).isEqualTo(PERIOD_END)
        }

    @Test
    fun `the previous subscription must be stopped before a new one opens`() =
        runTest {
            seedPaidAgain(PERIOD_END)
            provider.failCancelFor("cust_x:sub_old")

            assertThat(runCatching { useCase.execute("tr_2") }.isFailure).isEqualTo(true)

            assertThat(provider.createSubscriptionCalls).isEmpty()
            assertThat(ledger.recorded).isEmpty()
        }

    @Test
    fun `a payment still opens a subscription when the previous one expires meanwhile`() =
        runTest {
            seedPaidAgain(FIXED_NOW.minusSeconds(1))
            repository.beforeCompareAndSet = { repository.save(repository.findByUserId(userId)!!.expire()) }

            assertThat(useCase.execute("tr_2")).isInstanceOf(IngestOutcome.Applied::class)

            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
        }

    @Test
    fun `a resume landing meanwhile gives way to the paid subscription`() =
        runTest {
            seedPaidAgain(PERIOD_END)
            repository.beforeCompareAndSet = {
                repository.save(repository.findByUserId(userId)!!.reactivate("cust_x:sub_resumed", PERIOD_END))
            }

            assertThat(useCase.execute("tr_2")).isInstanceOf(IngestOutcome.Applied::class)

            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(provider.cancelCalls).isEqualTo(listOf("cust_x:sub_old", "cust_x:sub_resumed"))
        }

    @Test
    fun `two payments made in parallel leave one subscription running`() =
        runTest {
            seedPaidAgain(PERIOD_END)
            seedFirstPayment("tr_3")
            val opened = provider.subscriptionToCreate
            provider.duringCreateSubscription = {
                provider.subscriptionToCreate = providerState(userId, externalRef = "cust_x:sub_third")
                useCase.execute("tr_3")
                provider.subscriptionToCreate = opened
            }

            useCase.execute("tr_2")

            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(provider.cancelCalls.last()).isEqualTo("cust_x:sub_third")
        }

    @Test
    fun `overlapping deliveries never cancel the subscription they share`() =
        runTest {
            seedPaidAgain(PERIOD_END)
            provider.duringCreateSubscription = { useCase.execute("tr_2") }

            useCase.execute("tr_2")

            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(provider.cancelCalls.distinct()).isEqualTo(listOf("cust_x:sub_old"))
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `a late charge of a replaced subscription opens nothing`() =
        runTest {
            for (status in listOf(SubscriptionStatus.PENDING_CANCELLATION, SubscriptionStatus.EXPIRED)) {
                repository.save(subscription(userId = userId, externalRef = subscriptionRef, status = status))
                provider.seed(providerState(userId, externalRef = "cust_x:sub_old"), ref = "tr_late")

                assertThat(useCase.execute("tr_late")).isEqualTo(IngestOutcome.Ignored)

                assertThat(provider.createSubscriptionCalls).isEmpty()
            }
        }

    @Test
    fun `ignores an unknown reference (forged or stale callback)`() =
        runTest {
            val outcome = useCase.execute("tr_missing")

            assertThat(outcome).isEqualTo(IngestOutcome.Ignored)
            assertThat(provider.createSubscriptionCalls).isEmpty()
            assertThat(publisher.events).isEmpty()
        }

    @Test
    fun `ignores a first payment that is not yet paid`() =
        runTest {
            provider.seed(providerState(userId, externalRef = "tr_1", status = SubscriptionStatus.EXPIRED, periodEnd = null))

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isEqualTo(IngestOutcome.Ignored)
            assertThat(provider.createSubscriptionCalls).isEmpty()
            assertThat(repository.findByUserId(userId)).isNull()
        }

    @Test
    fun `applies a legal transition on the existing subscription and re-publishes`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            provider.seed(providerState(userId, externalRef = subscriptionRef, status = SubscriptionStatus.PAST_DUE))
            val outcome = useCase.execute(subscriptionRef)

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            assertThat(repository.findByExternalRef(subscriptionRef)!!.status).isEqualTo(SubscriptionStatus.PAST_DUE)
            assertThat(provider.createSubscriptionCalls).hasSize(1)
            assertThat(publisher.events).hasSize(2)
        }

    @Test
    fun `refreshes period end and tier on a renewal with unchanged status`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            val laterEnd = PERIOD_END.plusSeconds(86_400)
            provider.seed(providerState(userId, externalRef = subscriptionRef, tier = Tier.of("patron"), periodEnd = laterEnd))
            val outcome = useCase.execute(subscriptionRef)

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            val stored = repository.findByExternalRef(subscriptionRef)!!
            assertThat(stored.periodEnd).isEqualTo(laterEnd)
            assertThat(stored.tier).isEqualTo(Tier.of("patron"))
        }

    @Test
    fun `redelivery of an identical subscription state is a no-op without re-publish`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            provider.seed(providerState(userId, externalRef = subscriptionRef))
            val outcome = useCase.execute(subscriptionRef)

            assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `sends a contract confirmation on the first payment and no renewal receipt`() =
        runTest {
            seedFirstPayment()

            useCase.execute("tr_1")

            assertThat(notifier.contractConfirmations).hasSize(1)
            assertThat(notifier.contractConfirmations.single().userId).isEqualTo(userId)
            assertThat(notifier.renewalReceipts).isEmpty()
        }

    @Test
    fun `does not re-send the confirmation on a redelivered first payment`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            useCase.execute("tr_1")

            assertThat(notifier.contractConfirmations).hasSize(1)
        }

    @Test
    fun `sends a renewal receipt when the period advances, not a contract confirmation`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            val laterEnd = PERIOD_END.plusSeconds(86_400)
            provider.seed(providerState(userId, externalRef = subscriptionRef, periodEnd = laterEnd))
            useCase.execute(subscriptionRef)

            assertThat(notifier.renewalReceipts).hasSize(1)
            assertThat(notifier.renewalReceipts.single().periodEnd).isEqualTo(laterEnd)
            assertThat(notifier.contractConfirmations).hasSize(1)
        }

    @Test
    fun `does not send a receipt on a non-renewal transition`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")

            provider.seed(providerState(userId, externalRef = subscriptionRef, status = SubscriptionStatus.PAST_DUE))
            useCase.execute(subscriptionRef)

            assertThat(notifier.renewalReceipts).isEmpty()
        }

    @Test
    fun `a notifier failure never fails the webhook or subscription creation`() =
        runTest {
            seedFirstPayment()
            notifier.failOnce = true

            val outcome = useCase.execute("tr_1")

            assertThat(outcome).isInstanceOf(IngestOutcome.Applied::class)
            assertThat(repository.findByUserId(userId)!!.externalRef).isEqualTo(subscriptionRef)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `a stray renewal webhook does not resurrect a scheduled non-renewal`() =
        runTest {
            val pending = subscription(userId = userId, status = SubscriptionStatus.PENDING_CANCELLATION, externalRef = subscriptionRef)
            repository.save(pending)
            provider.seed(providerState(userId, externalRef = subscriptionRef, status = SubscriptionStatus.ACTIVE))

            val outcome = useCase.execute(subscriptionRef)

            assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
            assertThat(repository.findByExternalRef(subscriptionRef)!!.status).isEqualTo(SubscriptionStatus.PENDING_CANCELLATION)
            assertThat(publisher.events).isEmpty()
        }

    @Test
    fun `drops an illegal transition without mutating or re-publishing`() =
        runTest {
            seedFirstPayment()
            useCase.execute("tr_1")
            provider.seed(providerState(userId, externalRef = subscriptionRef, status = SubscriptionStatus.EXPIRED))
            useCase.execute(subscriptionRef)

            provider.seed(providerState(userId, externalRef = subscriptionRef, status = SubscriptionStatus.PAST_DUE))
            val outcome = useCase.execute(subscriptionRef)

            assertThat(outcome).isEqualTo(IngestOutcome.Unchanged)
            assertThat(repository.findByExternalRef(subscriptionRef)!!.status).isEqualTo(SubscriptionStatus.EXPIRED)
        }

    @Test
    fun `a state without a period end never erases the known one`() =
        runTest {
            for (status in listOf(SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE, SubscriptionStatus.EXPIRED)) {
                repository.save(subscription(userId = userId, externalRef = subscriptionRef))
                provider.seed(providerState(userId, externalRef = subscriptionRef, status = status, periodEnd = null))

                useCase.execute(subscriptionRef)

                val stored = repository.findByUserId(userId)!!
                assertThat(stored.status).isEqualTo(status)
                assertThat(stored.periodEnd).isEqualTo(PERIOD_END)
            }
        }
}
