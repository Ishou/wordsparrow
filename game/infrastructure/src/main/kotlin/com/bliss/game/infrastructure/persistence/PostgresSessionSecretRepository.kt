package com.bliss.game.infrastructure.persistence

import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.domain.SessionId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.sql.Connection
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

class PostgresSessionSecretRepository(
    private val dataSource: DataSource,
) : SessionSecretRepository {
    override suspend fun find(sessionId: SessionId): String? =
        withContext(Dispatchers.IO) { dataSource.connection.use { select(it, sessionId) } }

    override suspend fun remember(
        sessionId: SessionId,
        hash: String,
    ): String =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement(INSERT_SQL).use { stmt ->
                    stmt.setObject(1, UUID.fromString(sessionId.value))
                    stmt.setString(2, hash)
                    stmt.executeUpdate()
                }
                // Gone again only if an erasure ran in between: the caller's own hash is then the right answer.
                select(conn, sessionId) ?: hash
            }
        }

    override suspend fun forget(sessionId: SessionId) {
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement("DELETE FROM session_secrets WHERE session_id = ?").use { stmt ->
                    stmt.setObject(1, UUID.fromString(sessionId.value))
                    stmt.executeUpdate()
                }
            }
        }
    }

    override suspend fun forgetUnseated(cutoff: Instant): Int =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.prepareStatement(FORGET_UNSEATED_SQL).use { stmt ->
                    stmt.setTimestamp(1, Timestamp.from(cutoff))
                    stmt.executeUpdate()
                }
            }
        }

    private fun select(
        conn: Connection,
        sessionId: SessionId,
    ): String? =
        conn.prepareStatement("SELECT secret_hash FROM session_secrets WHERE session_id = ?").use { stmt ->
            stmt.setObject(1, UUID.fromString(sessionId.value))
            stmt.executeQuery().use { rows -> if (rows.next()) rows.getString(1) else null }
        }

    private companion object {
        const val INSERT_SQL = "INSERT INTO session_secrets (session_id, secret_hash) VALUES (?, ?) ON CONFLICT (session_id) DO NOTHING"

        const val FORGET_UNSEATED_SQL =
            """
            DELETE FROM session_secrets s
             WHERE s.created_at < ?
               AND NOT EXISTS (SELECT 1 FROM lobby_players p WHERE p.session_id = s.session_id)
               AND NOT EXISTS (SELECT 1 FROM race_grids g WHERE g.session_id = s.session_id)
               AND NOT EXISTS (SELECT 1 FROM friend_group_members m WHERE m.session_id = s.session_id)
            """
    }
}
