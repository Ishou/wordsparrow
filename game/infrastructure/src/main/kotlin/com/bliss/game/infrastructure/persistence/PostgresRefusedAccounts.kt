package com.bliss.game.infrastructure.persistence

import com.bliss.game.domain.UserId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.sql.Connection
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

/** The rows of `refused_accounts`. A transaction that asks about an account holds it shared until it commits, so [add] waits for it: what it wrote is there to be found by whoever comes after [add]. */
internal class PostgresRefusedAccounts(
    private val ds: DataSource,
) {
    /** A transaction of its own that holds nothing else, so that nobody it waits for can wait for it. */
    suspend fun add(
        userId: UserId,
        now: Instant,
    ) = withContext(Dispatchers.IO) {
        ds.connection.use { conn ->
            conn.autoCommit = false
            try {
                conn.lock("pg_advisory_xact_lock", userId)
                conn
                    .prepareStatement(
                        "INSERT INTO refused_accounts (user_id, refused_at) VALUES (?, ?) " +
                            "ON CONFLICT (user_id) DO UPDATE SET refused_at = EXCLUDED.refused_at",
                    ).use { ps ->
                        ps.setObject(1, UUID.fromString(userId.value))
                        ps.setTimestamp(2, Timestamp.from(now))
                        ps.executeUpdate()
                    }
                conn.commit()
            } catch (e: Exception) {
                conn.rollback()
                throw e
            } finally {
                conn.autoCommit = true
            }
        }
    }

    suspend fun forget(cutoff: Instant): Int =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.prepareStatement("DELETE FROM refused_accounts WHERE refused_at < ?").use { ps ->
                    ps.setTimestamp(1, Timestamp.from(cutoff))
                    ps.executeUpdate()
                }
            }
        }

    /** Those of [accounts] that are refused. */
    fun among(
        conn: Connection,
        accounts: Set<UserId>,
    ): Set<UserId> {
        // Always in the same order, so that two transactions cannot deadlock.
        accounts.sortedBy { it.value }.forEach { conn.lock("pg_advisory_xact_lock_shared", it) }
        return conn.prepareStatement("SELECT user_id FROM refused_accounts WHERE user_id = ANY(?)").use { ps ->
            ps.setArray(1, conn.createArrayOf("uuid", accounts.map { UUID.fromString(it.value) }.toTypedArray()))
            ps.executeQuery().use { rs -> buildSet { while (rs.next()) add(UserId(rs.getString(1))) } }
        }
    }

    // Not the key of the user lock: whoever creates a lobby holds that one on another connection.
    private fun Connection.lock(
        function: String,
        userId: UserId,
    ) = prepareStatement("SELECT $function(hashtext(?))").use { ps ->
        ps.setString(1, "refused:${userId.value}")
        ps.execute()
    }
}
