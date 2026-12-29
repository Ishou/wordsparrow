package com.bliss.billing.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.billing.application.ports.ProviderSubscriptionRef
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeSubscriptionRepository
import com.bliss.billing.application.testdoubles.FixedClock
import com.bliss.billing.domain.SubscriptionStatus
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.EnumSource
import java.time.Duration
import java.time.Instant
import java.util.UUID

class ReconcileSubscriptionsTest {
    private val provider = FakeBillingProvider()
    private val repository = FakeSubscriptionRepository()
    private val useCase = ReconcileSubscriptions(provider, repository, FixedClock(FIXED_NOW))

    private val userId = UUID.randomUUID()

    private fun providerCharges(
        externalRef: String,
        createdAt: Instant? = FIXED_NOW.minus(Duration.ofDays(30)),
    ) {
        provider.activeSubscriptions.add(ProviderSubscriptionRef(externalRef, userId, createdAt))
    }

    @ParameterizedTest
    @EnumSource(SubscriptionStatus::class, names = ["PENDING_CANCELLATION", "CANCELED"])
    fun `cancels at the provider a subscription whose end is already recorded here`(status: SubscriptionStatus) =
        runTest {
            repository.save(subscription(userId, externalRef = "sub_ended", status = status))
            providerCharges("sub_ended")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1, cancelled = 1))
            assertThat(provider.cancelCalls).containsExactly("sub_ended")
        }

    @ParameterizedTest
    @EnumSource(SubscriptionStatus::class, names = ["ACTIVE", "PAST_DUE"])
    fun `leaves a subscription that is live on both sides alone`(status: SubscriptionStatus) =
        runTest {
            repository.save(subscription(userId, externalRef = "sub_live", status = status))
            providerCharges("sub_live")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1))
            assertThat(provider.cancelCalls).isEmpty()
        }

    @Test
    fun `only reports a provider subscription with no local row`() =
        runTest {
            providerCharges("sub_unknown")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1, mismatches = 1))
            assertThat(provider.cancelCalls).isEmpty()
        }

    @Test
    fun `only reports an expired row the provider still charges, since a failed charge also expires a row`() =
        runTest {
            repository.save(subscription(userId, externalRef = "sub_expired", status = SubscriptionStatus.EXPIRED))
            providerCharges("sub_expired")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1, mismatches = 1))
            assertThat(provider.cancelCalls).isEmpty()
            assertThat(repository.findByUserId(userId)?.status).isEqualTo(SubscriptionStatus.EXPIRED)
        }

    @Test
    fun `does not report a subscription the payment webhook may still be recording`() =
        runTest {
            providerCharges("sub_new", createdAt = FIXED_NOW.minus(Duration.ofHours(1)))

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1))
        }

    @Test
    fun `reports a live row the provider no longer charges and keeps the access`() =
        runTest {
            repository.save(subscription(userId, externalRef = "sub_gone", status = SubscriptionStatus.ACTIVE))

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 0, mismatches = 1))
            assertThat(repository.findByUserId(userId)?.status).isEqualTo(SubscriptionStatus.ACTIVE)
        }

    @Test
    fun `does not report a row cancelled while the provider was being listed`() =
        runTest {
            repository.save(subscription(userId, externalRef = "sub_racing", status = SubscriptionStatus.ACTIVE))
            provider.duringListActive = {
                repository.save(subscription(userId, externalRef = "sub_racing", status = SubscriptionStatus.PENDING_CANCELLATION))
            }

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 0))
        }

    @Test
    fun `a cancel that fails is reported and does not stop the others`() =
        runTest {
            val other = UUID.randomUUID()
            repository.save(subscription(userId, externalRef = "sub_down", status = SubscriptionStatus.PENDING_CANCELLATION))
            repository.save(subscription(other, externalRef = "sub_next", status = SubscriptionStatus.PENDING_CANCELLATION))
            providerCharges("sub_down")
            providerCharges("sub_next")
            provider.failCancelFor("sub_down")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 2, cancelled = 1, mismatches = 1))
            assertThat(provider.cancelCalls).containsExactly("sub_next")
        }

    @Test
    fun `reports a late cancel, since the player may have been charged after the end`() =
        runTest {
            repository.save(
                subscription(
                    userId,
                    externalRef = "sub_late",
                    status = SubscriptionStatus.PENDING_CANCELLATION,
                    periodEnd = FIXED_NOW.minusSeconds(1),
                ),
            )
            providerCharges("sub_late")

            assertThat(useCase.execute()).isEqualTo(ReconciliationSummary(providerActive = 1, cancelled = 1, mismatches = 1))
        }
}
