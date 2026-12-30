package com.bliss.billing.application.ports

import java.util.UUID

/** What the provider's records prove about every payment a user ever started (ADR-0082). */
enum class PaymentStanding {
    /** At least one payment was taken; a later refund or dispute does not change that. */
    TAKEN,

    /** None was taken yet, but at least one may still be. */
    MAY_STILL_BE_TAKEN,

    /** Every payment ended without being taken, for good. */
    NEVER_TAKEN,

    /** No provider customer is on file, and one is always written before a first payment: nothing was taken. */
    NO_CUSTOMER,

    /** The provider's records do not settle the question. */
    UNKNOWN,
}

/** Anti-corruption port over the provider's payment history of one user, all orders together. */
interface PaymentHistory {
    suspend fun standingOf(userId: UUID): PaymentStanding
}
