package com.bliss.billing.application.ports

import java.time.Instant
import java.util.UUID

/** The addresses given at checkout by users of whom billing holds no trace of a payment (ADR-0082). */
interface CheckoutAddressStore {
    /** Users with an address on file, no trace of a payment, and no order started after [startedBy]. */
    suspend fun findUnpaid(
        startedBy: Instant,
        limit: Int,
    ): List<UUID>

    /** Erases the user's addresses if the conditions of [findUnpaid] still hold when it writes; returns the number erased. */
    suspend fun eraseIfStillUnpaid(
        userId: UUID,
        startedBy: Instant,
    ): Int
}
