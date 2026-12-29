package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.EventIdGenerator
import com.bliss.billing.application.ports.SubscriptionChanged
import com.bliss.billing.application.ports.SubscriptionPublisher
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.domain.Subscription
import org.slf4j.LoggerFactory
import kotlin.coroutines.cancellation.CancellationException

/** Counters from one expiry-sweep pass; the worker logs them as the run summary. */
data class ExpireLapsedCancellationsSummary(
    val expired: Int,
    val postponed: Int = 0,
)

/** Scheduled-sweep backstop that ends a résiliation at `periodEnd`: identity maps status alone to entitlement (no periodEnd), so a lapsed `PENDING_CANCELLATION` must transition to `EXPIRED` and emit `SubscriptionChanged` or the user keeps premium forever (CGV Art. 14.1, ADR-0078). A row expires only once the provider has stopped charging. Idempotent and safe to repeat. */
class ExpireLapsedCancellations(
    private val provider: BillingProviderPort,
    private val repository: SubscriptionRepository,
    private val publisher: SubscriptionPublisher,
    private val clock: Clock,
    private val eventIds: EventIdGenerator,
) {
    private val log = LoggerFactory.getLogger(ExpireLapsedCancellations::class.java)

    suspend fun execute(): ExpireLapsedCancellationsSummary {
        val now = clock.now()
        val lapsed = repository.listPendingCancellationExpiredAt(now)
        var expiredCount = 0
        var postponed = 0
        for (subscription in lapsed) {
            if (!stoppedAtProvider(subscription)) {
                postponed++
                continue
            }
            val expired = subscription.expire()
            // Compare-and-set: skip a row a concurrent reactivate has flipped back to active between the list and this write, so the sweep never clobbers active→expired.
            if (!repository.compareAndSetFromPendingCancellation(expired)) continue
            expiredCount++
            publisher.publish(
                SubscriptionChanged(
                    eventId = eventIds.newEventId(),
                    userId = expired.userId,
                    tier = expired.tier,
                    status = expired.status,
                    periodEnd = expired.periodEnd,
                    source = expired.source,
                    changedAt = now,
                ),
            )
        }
        return ExpireLapsedCancellationsSummary(expiredCount, postponed)
    }

    private suspend fun stoppedAtProvider(subscription: Subscription): Boolean {
        val stillCharged =
            try {
                val state = provider.fetchByReference(subscription.externalRef)
                // An unreadable state is cancelled too: the call has no effect on a subscription that is gone.
                if (state?.status?.isLive() != false) provider.cancel(subscription.externalRef)
                state?.status?.isLive() == true
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                logMismatch("expiry_cancel_failed", subscription, e)
                return false
            }
        if (stillCharged) logMismatch("cancelled_after_end", subscription)
        return true
    }

    private fun logMismatch(
        kind: String,
        subscription: Subscription,
        cause: Exception? = null,
    ) {
        log.warn(
            "event=billing_mismatch kind={} user_id={} external_ref={}",
            kind,
            subscription.userId,
            subscription.externalRef,
            cause,
        )
    }
}
