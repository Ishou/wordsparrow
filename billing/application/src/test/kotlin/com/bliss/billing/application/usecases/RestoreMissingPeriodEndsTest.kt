package com.bliss.billing.application.usecases

import assertk.assertThat
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeSubscriptionRepository
import com.bliss.billing.application.testdoubles.FixedClock
import com.bliss.billing.application.testdoubles.InMemoryProcessedEventLedger
import com.bliss.billing.application.testdoubles.RecordingContractConfirmationNotifier
import com.bliss.billing.application.testdoubles.RecordingSubscriptionPublisher
import com.bliss.billing.application.testdoubles.SequentialEventIdGenerator
import com.bliss.billing.domain.SubscriptionStatus
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

class RestoreMissingPeriodEndsTest {
    private val provider = FakeBillingProvider()
    private val repository = FakeSubscriptionRepository()
    private val publisher = RecordingSubscriptionPublisher()
    private val notifier = RecordingContractConfirmationNotifier()
    private val clock = FixedClock(FIXED_NOW)
    private val eventIds = SequentialEventIdGenerator()
    private val useCase = RestoreMissingPeriodEnds(repository, provider)
    private val ingest =
        IngestProviderEvent(provider, repository, publisher, InMemoryProcessedEventLedger(), clock, eventIds, notifier)

    private val userId = UUID.randomUUID()

    @Test
    fun `fills only the rows that lost their date and is safe to repeat`() =
        runTest {
            val known = subscription(externalRef = "sub_known")
            repository.save(known)
            provider.seed(providerState(known.userId, externalRef = "sub_known", periodEnd = PERIOD_END.plusSeconds(1)))
            repository.save(subscription(userId = userId, periodEnd = null))
            provider.seed(providerState(userId))

            assertThat(useCase.execute()).isEqualTo(1)
            assertThat(useCase.execute()).isEqualTo(0)

            assertThat(repository.findByUserId(userId)!!.periodEnd).isEqualTo(PERIOD_END)
            assertThat(repository.findByUserId(known.userId)).isEqualTo(known)
        }

    @Test
    fun `the first renewal after a restored date sends exactly one receipt and one event`() =
        runTest {
            repository.save(subscription(userId = userId, periodEnd = null))
            provider.seed(providerState(userId))
            useCase.execute()
            ingest.execute("sub_test")
            assertThat(notifier.renewalReceipts).isEmpty()
            assertThat(publisher.events).isEmpty()

            val renewedTo = PERIOD_END.plus(Duration.ofDays(31))
            provider.seed(providerState(userId, periodEnd = renewedTo))
            repeat(2) { ingest.execute("sub_test") }

            assertThat(notifier.renewalReceipts).hasSize(1)
            assertThat(notifier.renewalReceipts.single().periodEnd).isEqualTo(renewedTo)
            assertThat(publisher.events).hasSize(1)
        }

    @Test
    fun `a scheduled non-renewal without a date expires once its date is restored`() =
        runTest {
            val pending = SubscriptionStatus.PENDING_CANCELLATION
            repository.save(subscription(userId = userId, status = pending, periodEnd = null))
            provider.seed(providerState(userId, status = SubscriptionStatus.CANCELED, periodEnd = FIXED_NOW.minusSeconds(1)))
            val expire = ExpireLapsedCancellations(provider, repository, publisher, clock, eventIds)
            assertThat(expire.execute().expired).isEqualTo(0)

            useCase.execute()

            assertThat(repository.findByUserId(userId)!!.status).isEqualTo(pending)
            assertThat(expire.execute().expired).isEqualTo(1)
        }

    @Test
    fun `one unreadable subscription does not stop the others`() =
        runTest {
            val unreadable = subscription(externalRef = "sub_down", periodEnd = null)
            repository.save(unreadable)
            provider.failFetchFor("sub_down")
            repository.save(subscription(userId = userId, periodEnd = null))
            provider.seed(providerState(userId))

            assertThat(useCase.execute()).isEqualTo(1)

            assertThat(repository.findByUserId(unreadable.userId)!!.periodEnd).isNull()
            assertThat(repository.findByUserId(userId)!!.periodEnd).isEqualTo(PERIOD_END)
        }
}
