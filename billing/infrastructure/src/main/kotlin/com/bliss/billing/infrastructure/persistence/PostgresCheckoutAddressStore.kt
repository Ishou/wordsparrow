package com.bliss.billing.infrastructure.persistence

import com.bliss.billing.application.ports.CheckoutAddressStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID
import javax.sql.DataSource

class PostgresCheckoutAddressStore(
    private val dataSource: DataSource,
) : CheckoutAddressStore {
    override suspend fun findUnpaid(
        startedBy: Instant,
        limit: Int,
    ): List<UUID> =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement(SELECT_UNPAID_SQL).use { stmt ->
                    stmt.setObject(1, startedBy.atOffset(ZoneOffset.UTC))
                    stmt.setInt(2, limit)
                    stmt.executeQuery().use { rs ->
                        buildList { while (rs.next()) add(rs.getObject("user_id", UUID::class.java)) }
                    }
                }
            }
        }

    override suspend fun eraseIfStillUnpaid(
        userId: UUID,
        startedBy: Instant,
    ): Int =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement(ERASE_SQL).use { stmt ->
                    stmt.setObject(1, userId)
                    stmt.setObject(2, startedBy.atOffset(ZoneOffset.UTC))
                    stmt.executeUpdate()
                }
            }
        }

    private companion object {
        // Subscriptions go with the account; legal emails and renewal notices stay, and only a payer has any.
        const val STILL_UNPAID =
            "NOT EXISTS (SELECT 1 FROM billing_checkout_consents r WHERE r.user_id = c.user_id AND r.accepted_at > ?) " +
                "AND NOT EXISTS (SELECT 1 FROM billing_subscriptions s WHERE s.user_id = c.user_id) " +
                "AND NOT EXISTS (SELECT 1 FROM billing_outbound_emails o WHERE o.user_id = c.user_id) " +
                "AND NOT EXISTS (SELECT 1 FROM billing_renewal_notices n WHERE n.user_id = c.user_id)"

        // Random order: users kept run after run must not fill every batch.
        const val SELECT_UNPAID_SQL =
            "SELECT c.user_id FROM billing_checkout_consents c WHERE c.email IS NOT NULL AND $STILL_UNPAID " +
                "GROUP BY c.user_id ORDER BY random() LIMIT ?"
        const val ERASE_SQL =
            "UPDATE billing_checkout_consents c SET email = NULL " +
                "WHERE c.user_id = ? AND c.email IS NOT NULL AND $STILL_UNPAID"
    }
}
