package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.DeletedAccount
import com.bliss.billing.application.ports.DeletedAccounts
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import org.slf4j.LoggerFactory
import java.time.Instant
import kotlin.coroutines.cancellation.CancellationException

data class DeletionReplaySummary(
    val completed: Int = 0,
    val mismatches: Int = 0,
)

/** Finishes account deletions that left a subscription behind (ADR-0078). Safe to repeat: a finished one has no row left. */
class ReplayAccountDeletions(
    private val deletedAccounts: DeletedAccounts,
    private val repository: SubscriptionRepository,
    private val handleUserDeleted: HandleUserDeleted,
) {
    private val log = LoggerFactory.getLogger(ReplayAccountDeletions::class.java)

    suspend fun execute(): DeletionReplaySummary {
        var completed = 0
        var mismatches = 0
        for ((userId, deletions) in deletedAccounts.list().groupBy(DeletedAccount::userId)) {
            val row = repository.findByUserId(userId) ?: continue
            if (complete(row, deletions.maxOf { it.deletedAt })) completed++ else mismatches++
        }
        return DeletionReplaySummary(completed, mismatches)
    }

    private suspend fun complete(
        row: Subscription,
        deletedAt: Instant,
    ): Boolean {
        // Identity announces a deletion before it makes it, so a later payment can come from an account that still exists.
        if (row.isCharged() && repository.lastChangedAt(row.userId)?.isAfter(deletedAt) == true) {
            return mismatch("changed_after_deletion", row)
        }
        return try {
            handleUserDeleted.execute(row.userId)
            log.info("event=billing_deletion_completed user_id={}", row.userId)
            true
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            mismatch("deletion_failed", row, e)
        }
    }

    private fun mismatch(
        kind: String,
        row: Subscription,
        cause: Exception? = null,
    ): Boolean {
        log.warn("event=billing_mismatch kind={} user_id={} external_ref={}", kind, row.userId, row.externalRef, cause)
        return false
    }

    private fun Subscription.isCharged(): Boolean = status == SubscriptionStatus.ACTIVE || status == SubscriptionStatus.PAST_DUE
}
