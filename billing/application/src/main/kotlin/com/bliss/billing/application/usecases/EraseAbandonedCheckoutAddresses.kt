package com.bliss.billing.application.usecases

import com.bliss.billing.application.ports.CheckoutAddressStore
import com.bliss.billing.application.ports.Clock
import com.bliss.billing.application.ports.PaymentHistory
import com.bliss.billing.application.ports.PaymentStanding
import org.slf4j.LoggerFactory
import java.time.Duration
import java.time.Instant
import java.util.UUID
import kotlin.coroutines.cancellation.CancellationException

/** Counters from one pass, in users except [ordersDeleted]; [withoutCustomer] needed no answer from the provider; every kept user is in exactly one `kept` counter. */
data class AbandonedCheckoutSummary(
    val checked: Int = 0,
    val ordersDeleted: Int = 0,
    val withoutCustomer: Int = 0,
    val keptPaid: Int = 0,
    val keptPayable: Int = 0,
    val keptUnknown: Int = 0,
    val keptChanged: Int = 0,
    val keptUnanswered: Int = 0,
    val keptNotReached: Int = 0,
) {
    /** The provider refused some questions and settled none: the sign of a wrong key or an outage. */
    val providerSilent: Boolean
        get() = keptUnanswered > 0 && keptUnanswered + keptUnknown + withoutCustomer == checked
}

/** Deletes an order never paid, address and consent, 30 days after the user's last order; keeps it unless the provider proves no payment was taken or can be (ADR-0082). Safe to repeat. */
class EraseAbandonedCheckoutAddresses(
    private val addresses: CheckoutAddressStore,
    private val payments: PaymentHistory,
    private val clock: Clock,
    private val limit: Int = MAX_USERS_PER_RUN,
) {
    private val log = LoggerFactory.getLogger(EraseAbandonedCheckoutAddresses::class.java)

    suspend fun execute(): AbandonedCheckoutSummary {
        val startedBy = clock.now().minus(RETENTION)
        val users = addresses.findUnpaid(startedBy, limit)
        var summary = AbandonedCheckoutSummary()
        var refusalsInARow = 0
        for (userId in users) {
            if (refusalsInARow == MAX_REFUSALS_IN_A_ROW) break
            val standing = standingOf(userId)
            refusalsInARow =
                when (standing) {
                    null -> refusalsInARow + 1
                    PaymentStanding.NO_CUSTOMER -> refusalsInARow
                    else -> 0
                }
            summary = settle(summary.copy(checked = summary.checked + 1), userId, standing, startedBy)
        }
        return summary.copy(keptNotReached = users.size - summary.checked)
    }

    private suspend fun settle(
        summary: AbandonedCheckoutSummary,
        userId: UUID,
        standing: PaymentStanding?,
        startedBy: Instant,
    ): AbandonedCheckoutSummary =
        when (standing) {
            PaymentStanding.TAKEN -> summary.copy(keptPaid = summary.keptPaid + 1)
            PaymentStanding.MAY_STILL_BE_TAKEN -> summary.copy(keptPayable = summary.keptPayable + 1)
            PaymentStanding.UNKNOWN -> summary.copy(keptUnknown = summary.keptUnknown + 1)
            null -> summary.copy(keptUnanswered = summary.keptUnanswered + 1)
            PaymentStanding.NEVER_TAKEN, PaymentStanding.NO_CUSTOMER -> {
                val withoutCustomer = standing == PaymentStanding.NO_CUSTOMER
                val erased = addresses.eraseIfStillUnpaid(userId, startedBy, withoutCustomer)
                summary.copy(
                    ordersDeleted = summary.ordersDeleted + (erased ?: 0),
                    withoutCustomer = summary.withoutCustomer + if (withoutCustomer) 1 else 0,
                    keptChanged = summary.keptChanged + if (erased == null) 1 else 0,
                )
            }
        }

    // Null when the provider refuses or does not answer.
    private suspend fun standingOf(userId: UUID): PaymentStanding? =
        try {
            payments.standingOf(userId)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            // The class only: a provider message may repeat customer details.
            log.warn("event=billing_abandoned_checkout_unanswered cause={}", e.javaClass.simpleName)
            null
        }

    private companion object {
        val RETENTION: Duration = Duration.ofDays(30)
        const val MAX_USERS_PER_RUN = 200
        const val MAX_REFUSALS_IN_A_ROW = 5
    }
}
