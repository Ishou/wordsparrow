package com.bliss.billing.infrastructure.persistence

import com.bliss.billing.application.ports.CheckoutAddressStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.sql.Connection
import java.sql.SQLException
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
        withoutCustomer: Boolean,
    ): Int? =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.autoCommit = false
                try {
                    conn.createStatement().use { it.execute(LOCK_ORDERS_SQL) }
                    val deleted = conn.deleteUnpaid(userId, startedBy, withoutCustomer)
                    conn.commit()
                    deleted
                } catch (e: SQLException) {
                    conn.rollback()
                    if (e.sqlState != LOCK_TIMEOUT) throw e
                    null
                }
            }
        }

    private fun Connection.deleteUnpaid(
        userId: UUID,
        startedBy: Instant,
        withoutCustomer: Boolean,
    ): Int? =
        prepareStatement(DELETE_SQL).use { stmt ->
            stmt.setObject(1, userId)
            stmt.setBoolean(2, withoutCustomer)
            stmt.setObject(3, startedBy.atOffset(ZoneOffset.UTC))
            stmt.executeQuery().use { rs ->
                rs.next()
                rs.getInt("deleted").takeIf { rs.getBoolean("unpaid") }
            }
        }

    private companion object {
        const val LOCK_TIMEOUT = "55P03"

        // Subscriptions go with the account; legal emails and renewal notices stay, and only a payer has any.
        const val NO_TRACE_OF_A_PAYMENT =
            "(SELECT user_id, accepted_at AS started_at FROM billing_checkout_consents " +
                "UNION ALL SELECT user_id, created_at FROM billing_customers) c " +
                "WHERE NOT EXISTS (SELECT 1 FROM billing_subscriptions s WHERE s.user_id = c.user_id) " +
                "AND NOT EXISTS (SELECT 1 FROM billing_outbound_emails o WHERE o.user_id = c.user_id) " +
                "AND NOT EXISTS (SELECT 1 FROM billing_renewal_notices n WHERE n.user_id = c.user_id)"

        // Random order: users kept run after run must not fill every batch.
        const val SELECT_UNPAID_SQL =
            "SELECT c.user_id FROM $NO_TRACE_OF_A_PAYMENT " +
                "GROUP BY c.user_id HAVING max(c.started_at) <= ? ORDER BY random() LIMIT ?"

        // A checkout writes its consent before it reads the customer, so it either stops the deletion or finds no customer.
        const val LOCK_ORDERS_SQL =
            "SET LOCAL lock_timeout = '2s'; LOCK TABLE billing_checkout_consents IN SHARE ROW EXCLUSIVE MODE"
        const val DELETE_SQL =
            "WITH unpaid AS (SELECT c.user_id FROM $NO_TRACE_OF_A_PAYMENT AND c.user_id = ? " +
                "AND NOT (? AND EXISTS (SELECT 1 FROM billing_customers k WHERE k.user_id = c.user_id)) " +
                "GROUP BY c.user_id HAVING max(c.started_at) <= ?), " +
                "orders AS (DELETE FROM billing_checkout_consents WHERE user_id IN (SELECT user_id FROM unpaid) RETURNING 1), " +
                "customer AS (DELETE FROM billing_customers WHERE user_id IN (SELECT user_id FROM unpaid)) " +
                "SELECT (SELECT count(*) FROM orders) AS deleted, EXISTS (SELECT 1 FROM unpaid) AS unpaid"
    }
}
