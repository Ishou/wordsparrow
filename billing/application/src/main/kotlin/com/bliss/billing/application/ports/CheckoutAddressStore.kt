package com.bliss.billing.application.ports

import java.time.Instant
import java.util.UUID

/** The orders of users of whom billing holds no trace of a payment (ADR-0082). */
interface CheckoutAddressStore {
    /** Users with an order or a provider customer on file, no trace of a payment, and no order started after [startedBy]. */
    suspend fun findUnpaid(
        startedBy: Instant,
        limit: Int,
    ): List<UUID>

    /** Deletes the user's orders and provider customer reference; returns the number of orders deleted, or null when the conditions of [findUnpaid] no longer hold, a customer appeared despite [withoutCustomer], or the orders are busy. */
    suspend fun eraseIfStillUnpaid(
        userId: UUID,
        startedBy: Instant,
        withoutCustomer: Boolean,
    ): Int?
}
