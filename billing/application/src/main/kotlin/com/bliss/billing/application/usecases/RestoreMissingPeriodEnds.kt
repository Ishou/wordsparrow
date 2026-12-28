package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.BillingProviderPort
import com.bliss.billing.application.ports.SubscriptionRepository
import com.bliss.billing.domain.Subscription
import org.slf4j.LoggerFactory
import java.time.Instant
import kotlin.coroutines.cancellation.CancellationException

/** Fills the period end of live subscriptions that have none, read from the provider; sends no event and no email, since neither the status nor the paid period changes. Idempotent. */
class RestoreMissingPeriodEnds(
    private val repository: SubscriptionRepository,
    private val provider: BillingProviderPort,
) {
    private val log = LoggerFactory.getLogger(RestoreMissingPeriodEnds::class.java)

    suspend fun execute(): Int {
        val missing = repository.listActive().filter { it.periodEnd == null }
        val restored =
            missing.count { row ->
                val periodEnd = provider.periodEndOrNull(row)
                periodEnd != null && repository.fillMissingPeriodEnd(row.copy(periodEnd = periodEnd))
            }
        log.info("event=billing_restore_period_ends_done missing={} restored={}", missing.size, restored)
        return restored
    }

    private suspend fun BillingProviderPort.periodEndOrNull(row: Subscription): Instant? =
        try {
            fetchByReference(row.externalRef)?.periodEnd
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            log.warn("event=billing_period_end_unreadable user_id={}", row.userId, e)
            null
        }
}
