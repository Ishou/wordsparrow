package com.bliss.billing.application.ports

import java.time.Instant
import java.util.UUID

data class DeletedAccount(
    val userId: UUID,
    val deletedAt: Instant,
)

/** The account deletions identity announced and the event stream still holds (ADR-0049). */
fun interface DeletedAccounts {
    suspend fun list(): List<DeletedAccount>
}
