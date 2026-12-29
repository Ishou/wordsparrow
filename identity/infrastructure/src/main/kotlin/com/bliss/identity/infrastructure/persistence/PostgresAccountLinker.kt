package com.bliss.identity.infrastructure.persistence

import com.bliss.identity.application.ports.AccountLinker
import com.bliss.identity.domain.provider.UserProvider
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId
import com.bliss.identity.infrastructure.provider.toWire
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.sql.Connection
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit
import java.util.UUID
import javax.sql.DataSource

class PostgresAccountLinker(
    private val dataSource: DataSource,
) : AccountLinker {
    override suspend fun link(
        link: UserProvider,
        newAccount: User?,
    ): UserId =
        withContext(Dispatchers.IO) {
            dataSource.connection.use { conn ->
                conn.autoCommit = false
                try {
                    newAccount?.let { conn.insertUser(it) }
                    val linked = conn.insertLink(link)
                    if (linked) conn.commit() else conn.rollback()
                    if (linked) link.userId else conn.holderOf(link)
                } catch (cause: Exception) {
                    conn.rollback()
                    throw cause
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    private fun Connection.insertLink(link: UserProvider): Boolean =
        prepareStatement(INSERT_SQL).use { stmt ->
            stmt.setObject(1, link.userId.value)
            stmt.setString(2, link.provider.toWire())
            stmt.setString(3, link.subject.value)
            stmt.setString(4, link.emailAtLink)
            stmt.setObject(5, link.linkedAt.truncatedTo(ChronoUnit.MICROS).atOffset(ZoneOffset.UTC))
            stmt.executeUpdate() == 1
        }

    private fun Connection.holderOf(link: UserProvider): UserId =
        prepareStatement(SELECT_HOLDER_SQL).use { stmt ->
            stmt.setString(1, link.provider.toWire())
            stmt.setString(2, link.subject.value)
            stmt.executeQuery().use { rs ->
                check(rs.next()) { "the account that held this link is gone" }
                UserId(rs.getObject("user_id", UUID::class.java))
            }
        }

    companion object {
        private const val INSERT_SQL =
            "INSERT INTO identity_user_providers (user_id, provider, subject, email_at_link, linked_at) " +
                "VALUES (?, ?, ?, ?, ?) ON CONFLICT (provider, subject) DO NOTHING"
        private const val SELECT_HOLDER_SQL =
            "SELECT user_id FROM identity_user_providers WHERE provider = ? AND subject = ?"
    }
}
