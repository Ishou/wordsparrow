package com.bliss.billing.infrastructure.provider

import com.bliss.billing.application.ports.PaymentHistory
import com.bliss.billing.application.ports.PaymentStanding
import java.util.UUID

/** Mollie [PaymentHistory] (ADR-0082): reads the customer's whole payment list, renewals included. */
class MolliePaymentHistory(
    private val client: MollieClient,
    private val customerStore: MollieCustomerStore,
) : PaymentHistory {
    override suspend fun standingOf(userId: UUID): PaymentStanding {
        val customerId = customerStore.findCustomerId(userId) ?: return PaymentStanding.NO_CUSTOMER
        val payments = allPayments(customerId) ?: return PaymentStanding.UNKNOWN
        return when {
            payments.any { it.paidAt != null || it.status in TAKEN } -> PaymentStanding.TAKEN
            payments.any { it.status in PAYABLE } -> PaymentStanding.MAY_STILL_BE_TAKEN
            payments.all { it.status in ENDED_UNPAID } -> PaymentStanding.NEVER_TAKEN
            else -> PaymentStanding.UNKNOWN
        }
    }

    // Null when the list cannot be read to its end; a customer without a payment has one empty page.
    private suspend fun allPayments(customerId: String): List<MolliePaymentRecord>? {
        val all = mutableListOf<MolliePaymentRecord>()
        var cursor: String? = null
        repeat(MAX_PAGES) {
            val page = client.listCustomerPayments(customerId, cursor, PAGE_SIZE)
            val contradictory = page.payments.isEmpty() && (cursor != null || page.nextCursor != null)
            if (page.incomplete || contradictory) return null
            all += page.payments
            cursor = page.nextCursor ?: return all
        }
        return null
    }

    private companion object {
        const val PAGE_SIZE = 250
        const val MAX_PAGES = 20

        // The SDK has no refunded or disputed status: both are amounts beside it (ADR-0082).
        val TAKEN = setOf("paid", "authorized")
        val PAYABLE = setOf("open", "pending")
        val ENDED_UNPAID = setOf("expired", "canceled", "failed")
    }
}
