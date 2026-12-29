package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.ProviderSubscriptionRef
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.domain.Subscription
import com.bliss.billing.domain.SubscriptionStatus
import org.slf4j.LoggerFactory
import java.time.Duration
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

/** Counters from one reconciliation pass; [mismatches] are the cases a person must settle. */
data class ReconciliationSummary(
    val providerActive: Int,
    val cancelled: Int = 0,
    val mismatches: Int = 0,
)

/** Compares our subscriptions with the provider's (ADR-0078): cancels only what our own row already records as ended, reports every other difference, never changes an access. Safe to repeat. */
class ReconcileSubscriptions(
    private val provider: BillingProviderPort,
    private val repository: SubscriptionRepository,
    private val clock: Clock,
) {
    private val log = LoggerFactory.getLogger(ReconcileSubscriptions::class.java)

    suspend fun execute(): ReconciliationSummary {
        // Read before the provider list, so a subscription opened meanwhile is never taken for a missing one.
        val charged = repository.listActive().filter { it.isCharged() }
        val providerActive = provider.listActiveSubscriptions()
        val outcomes = providerActive.map { settle(it) }
        val providerRefs = providerActive.map { it.externalRef }.toSet()
        val notCharged = charged.count { it.externalRef !in providerRefs && reportNotCharged(it) }
        return ReconciliationSummary(
            providerActive = providerActive.size,
            cancelled = outcomes.count { it.cancelled },
            mismatches = outcomes.count { it.mismatch } + notCharged,
        )
    }

    private suspend fun settle(ref: ProviderSubscriptionRef): Outcome {
        val local = repository.findByExternalRef(ref.externalRef)
        return when (local?.status) {
            SubscriptionStatus.ACTIVE, SubscriptionStatus.PAST_DUE -> Outcome()
            SubscriptionStatus.PENDING_CANCELLATION, SubscriptionStatus.CANCELED -> cancel(local)
            // A failed charge also expires a row, and the provider may collect the next one: not proof of an ending.
            SubscriptionStatus.EXPIRED -> mismatch("expired_here", ref.userId, ref.externalRef)
            null -> if (ref.isRecent()) Outcome() else mismatch("unknown_here", ref.userId, ref.externalRef)
        }
    }

    private suspend fun cancel(local: Subscription): Outcome {
        try {
            provider.cancel(local.externalRef)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            return mismatch("cancel_failed", local.userId, local.externalRef, e)
        }
        log.info("event=billing_reconcile_cancelled user_id={} external_ref={}", local.userId, local.externalRef)
        val endedBeforeCancel = local.periodEnd?.isAfter(clock.now()) != true
        val outcome = if (endedBeforeCancel) mismatch("cancelled_after_end", local.userId, local.externalRef) else Outcome()
        return outcome.copy(cancelled = true)
    }

    private suspend fun reportNotCharged(listed: Subscription): Boolean {
        val current = repository.findByUserId(listed.userId)
        if (current?.externalRef != listed.externalRef || !current.isCharged()) return false
        return mismatch("not_charged", current.userId, current.externalRef).mismatch
    }

    private fun mismatch(
        kind: String,
        userId: UUID?,
        externalRef: String,
        cause: Exception? = null,
    ): Outcome {
        log.warn("event=billing_mismatch kind={} user_id={} external_ref={}", kind, userId, externalRef, cause)
        return Outcome(mismatch = true)
    }

    private fun Subscription.isCharged(): Boolean = status == SubscriptionStatus.ACTIVE || status == SubscriptionStatus.PAST_DUE

    private fun ProviderSubscriptionRef.isRecent(): Boolean = createdAt?.isAfter(clock.now().minus(RECORDING_DELAY)) == true

    private data class Outcome(
        val cancelled: Boolean = false,
        val mismatch: Boolean = false,
    )

    private companion object {
        // The provider retries a failed payment webhook for about a day; until then the row may still be coming.
        val RECORDING_DELAY: Duration = Duration.ofDays(2)
    }
}
