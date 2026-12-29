package com.bliss.billing.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.billing.application.ports.DeletedAccount
import com.bliss.billing.application.testdoubles.FakeBillingProvider
import com.bliss.billing.application.testdoubles.FakeSubscriptionRepository
import com.bliss.billing.application.testdoubles.FixedClock
import com.bliss.billing.application.testdoubles.RecordingSubscriptionPublisher
import com.bliss.billing.application.testdoubles.SequentialEventIdGenerator
import com.bliss.billing.domain.SubscriptionStatus
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.util.UUID

class ReplayAccountDeletionsTest {
    private val provider = FakeBillingProvider()
    private val repository = FakeSubscriptionRepository()
    private val handler =
        HandleUserDeleted(provider, repository, RecordingSubscriptionPublisher(), FixedClock(FIXED_NOW), SequentialEventIdGenerator())
    private val deletions = mutableListOf<DeletedAccount>()
    private val useCase = ReplayAccountDeletions({ deletions }, repository, handler)

    private val userId = UUID.randomUUID()
    private val deletedAt = FIXED_NOW.minusSeconds(3600)

    private suspend fun saveRow(
        status: SubscriptionStatus,
        secondsAfterDeletion: Long,
        id: UUID = userId,
        externalRef: String = "sub_1",
    ) {
        repository.saveStamp = deletedAt.plusSeconds(secondsAfterDeletion)
        repository.save(subscription(id, status = status, externalRef = externalRef))
    }

    @Test
    fun `finishes a deletion that never reached billing`() =
        runTest {
            saveRow(SubscriptionStatus.ACTIVE, secondsAfterDeletion = -60)
            deletions += DeletedAccount(userId, deletedAt)

            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary(completed = 1))
            assertThat(provider.cancelCalls).containsExactly("sub_1")
            assertThat(repository.findByUserId(userId)).isNull()
            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary())
        }

    @Test
    fun `finishes a deletion whose cancel had failed`() =
        runTest {
            saveRow(SubscriptionStatus.PENDING_CANCELLATION, secondsAfterDeletion = 60)
            deletions += DeletedAccount(userId, deletedAt)

            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary(completed = 1))
            assertThat(repository.findByUserId(userId)).isNull()
        }

    @Test
    fun `only reports a charged subscription that changed after the deletion`() =
        runTest {
            saveRow(SubscriptionStatus.ACTIVE, secondsAfterDeletion = 60)
            deletions += DeletedAccount(userId, deletedAt)

            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary(mismatches = 1))
            assertThat(provider.cancelCalls).isEmpty()
            assertThat(repository.findByUserId(userId)?.status).isEqualTo(SubscriptionStatus.ACTIVE)
        }

    @Test
    fun `a deletion that fails again is reported and does not stop the others`() =
        runTest {
            val other = UUID.randomUUID()
            saveRow(SubscriptionStatus.ACTIVE, secondsAfterDeletion = -60)
            saveRow(SubscriptionStatus.ACTIVE, secondsAfterDeletion = -60, id = other, externalRef = "sub_2")
            deletions += listOf(DeletedAccount(userId, deletedAt), DeletedAccount(other, deletedAt))
            provider.failCancelFor("sub_1")

            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary(completed = 1, mismatches = 1))
            assertThat(repository.findByUserId(userId)?.status).isEqualTo(SubscriptionStatus.PENDING_CANCELLATION)
        }

    @Test
    fun `leaves everyone else alone`() =
        runTest {
            saveRow(SubscriptionStatus.ACTIVE, secondsAfterDeletion = -60)
            deletions += DeletedAccount(UUID.randomUUID(), deletedAt)

            assertThat(useCase.execute()).isEqualTo(DeletionReplaySummary())
            assertThat(provider.cancelCalls).isEmpty()
        }
}
