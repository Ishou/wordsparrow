package com.bliss.billing.infrastructure.provider

import java.time.Instant
import java.time.LocalDate

/** Provider payment snapshot, reduced to primitives so no Mollie SDK type leaks past this boundary (ADR-0078). */
data class MolliePayment(
    val id: String,
    val status: String,
    val checkoutUrl: String?,
    val customerId: String?,
    val subscriptionId: String?,
    val metadata: Map<String, String>,
    // The mandate a paid first payment established; the recurring subscription is created against it (ADR-0078).
    val mandateId: String? = null,
)

/** One customer payment reduced to receipt primitives at the SDK boundary; amount stays the provider decimal string (ADR-0078: no PII). */
data class MolliePaymentRecord(
    val amountValue: String,
    val currency: String,
    val status: String,
    val paidAt: Instant?,
    val createdAt: Instant,
)

/** One page of a customer's payments, newest-first; [nextCursor] is the opaque `from` id for the next page or null on the last (ADR-0078). */
data class MolliePaymentPage(
    val payments: List<MolliePaymentRecord>,
    val nextCursor: String?,
    // No body, a next page without a cursor to reach it, or an empty list that is not shown to be this customer's.
    val incomplete: Boolean = false,
)

/** Provider mandate snapshot, reduced to primitives at the SDK boundary; [status] is the Mollie spelling (`valid`/`pending`/`invalid`), reactivation reuses the most recent "valid" mandate by [createdAt] so a refreshed card wins (ADR-0078). */
data class MollieMandate(
    val id: String,
    val status: String,
    val createdAt: Instant? = null,
)

/** Provider subscription snapshot, reduced to primitives at the SDK boundary (ADR-0078). */
data class MollieSubscription(
    val id: String,
    val customerId: String,
    val status: String,
    val nextPaymentDate: Instant?,
    val metadata: Map<String, String>,
    val startDate: LocalDate? = null,
    val canceledAt: Instant? = null,
    val createdAt: Instant? = null,
)

/** Raised by the boundary when a cancel targets a resource Mollie no longer has (404/410) or already cancelled (422), so cancel stays idempotent. */
class MollieResourceGoneException(
    message: String,
) : RuntimeException(message)

/** Thin SDK seam: tests mock this interface, not the adapter; only Mollie SDK import lives in its impl (ADR-0078). */
interface MollieClient {
    /** Create the provider Customer; [email] (nullable) rides on the Customer for receipts/invoices, omitted when absent (ADR-0082). */
    suspend fun createCustomer(
        userReference: String,
        email: String?,
    ): String

    suspend fun createFirstPayment(
        customerId: String,
        amountValue: String,
        currency: String,
        description: String,
        redirectUrl: String,
        cancelUrl: String,
        webhookUrl: String,
        metadata: Map<String, String>,
    ): MolliePayment

    suspend fun getPayment(paymentId: String): MolliePayment?

    /** The email on the provider Customer (set at checkout), or null when the customer or email is absent; billing never stores it (ADR-0082). */
    suspend fun getCustomerEmail(customerId: String): String?

    /** One page of a customer's payments newest-first, paging by the opaque `from` cursor (a payment id); [limit] is clamped by the caller. */
    suspend fun listCustomerPayments(
        customerId: String,
        from: String?,
        limit: Int,
    ): MolliePaymentPage

    /** Create the recurring subscription against an existing mandate (first payment must already be paid); [startDate] (YYYY-MM-DD, null = today) defers the first recurring charge to avoid double-billing period one. Calls sharing an [idempotencyKey] get the same subscription back. */
    suspend fun createSubscription(
        customerId: String,
        mandateId: String,
        amountValue: String,
        currency: String,
        interval: String,
        startDate: java.time.LocalDate?,
        description: String,
        webhookUrl: String,
        metadata: Map<String, String>,
        idempotencyKey: String?,
    ): MollieSubscription

    suspend fun getSubscription(
        customerId: String,
        subscriptionId: String,
    ): MollieSubscription?

    /** The customer's mandates (auto-paginated); reactivation reuses the first `valid` one to create a recurring subscription without a new checkout (ADR-0078). */
    suspend fun listMandates(customerId: String): List<MollieMandate>

    /** Every subscription across the organization (auto-paginated); read in the largest pages Mollie serves, one after the other. */
    suspend fun listAllSubscriptions(): List<MollieSubscription>

    /** Cancel at the provider. Throws [MollieResourceGoneException] when the subscription is already gone/cancelled. */
    suspend fun cancelSubscription(
        customerId: String,
        subscriptionId: String,
    )
}
