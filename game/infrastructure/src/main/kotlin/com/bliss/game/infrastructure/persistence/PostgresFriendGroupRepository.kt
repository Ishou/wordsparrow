package com.bliss.game.infrastructure.persistence

import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.ports.GuestForgottenException
import com.bliss.game.application.ports.TooManyGroupsException
import com.bliss.game.domain.FinishTime
import com.bliss.game.domain.FriendGroup
import com.bliss.game.domain.GroupCode
import com.bliss.game.domain.GroupId
import com.bliss.game.domain.GroupMember
import com.bliss.game.domain.GroupMemberId
import com.bliss.game.domain.GroupMemory
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.sql.Connection
import java.sql.PreparedStatement
import java.sql.ResultSet
import java.sql.SQLException
import java.sql.Timestamp
import java.sql.Types
import java.time.LocalDate
import java.util.UUID
import javax.sql.DataSource

class PostgresFriendGroupRepository(
    private val ds: DataSource,
) : FriendGroupRepository {
    private val refused = PostgresRefusedAccounts(ds)

    override suspend fun create(group: FriendGroup) =
        transaction { conn ->
            admit(conn, emptyList(), group.members)
            conn.run(
                "INSERT INTO friend_groups (code, name, minis_finished, last_day, run, run_before_gap, id) VALUES (?, ?, ?, ?, ?, ?, ?)",
            ) {
                setGroup(group)
            }
            group.members.forEach { insert(conn, group.id, it) }
        }

    override suspend fun findByCode(code: GroupCode): FriendGroup? =
        snapshot { conn -> conn.groups("WHERE code = ?") { setString(1, code.value) }.singleOrNull() }

    override suspend fun findByPlayer(player: GroupPlayer): List<FriendGroup> =
        snapshot { conn ->
            conn
                .groups(
                    "WHERE id IN (SELECT group_id FROM friend_group_members WHERE ${player.column()} = ?)",
                ) { setObject(1, player.key()) }
                .sortedBy { it.memberOf(player)?.joinedAt }
        }

    override suspend fun mutate(
        id: GroupId,
        edit: (FriendGroup) -> FriendGroup?,
    ): FriendGroup? =
        transaction { conn ->
            val before = conn.groups("WHERE id = ? FOR UPDATE") { setObject(1, id.value) }.singleOrNull() ?: return@transaction null
            val next = edit(before)
            when (next) {
                before -> Unit
                null -> conn.run("DELETE FROM friend_groups WHERE id = ?") { setObject(1, id.value) }
                else -> replace(conn, before, next)
            }
            next
        }

    override suspend fun findUnseen(cutoff: LocalDate): List<GroupId> =
        transaction { conn ->
            conn.query(
                "SELECT DISTINCT group_id FROM friend_group_members WHERE seen_on < ?",
                { setObject(1, cutoff) },
            ) { GroupId(uuid("group_id")) }
        }

    override suspend fun forgetFinishes(day: LocalDate): Int =
        transaction { conn ->
            conn.prepareStatement("DELETE FROM friend_group_finishes WHERE day < ?").use {
                it.setObject(1, day)
                it.executeUpdate()
            }
        }

    private fun replace(
        conn: Connection,
        before: FriendGroup,
        next: FriendGroup,
    ) {
        admit(conn, before.members, next.members)
        conn.run(
            "UPDATE friend_groups SET code = ?, name = ?, minis_finished = ?, last_day = ?, run = ?, run_before_gap = ? WHERE id = ?",
        ) {
            setGroup(next)
        }
        // A member that changed is written again with their days, which go with the former line.
        val former = (before.members - next.members.toSet()).map { it.id.value }
        conn.run("DELETE FROM friend_group_members WHERE id = ANY(?)") { setArray(1, conn.createArrayOf("uuid", former.toTypedArray())) }
        (next.members - before.members.toSet()).forEach { insert(conn, next.id, it) }
    }

    private fun PreparedStatement.setGroup(group: FriendGroup) {
        setString(1, group.code.value)
        setString(2, group.name.value)
        setInt(3, group.memory.minisFinished)
        setObject(4, group.memory.lastDay, Types.DATE)
        setInt(5, group.memory.run)
        setInt(6, group.memory.runBeforeGap)
        setObject(7, group.id.value)
    }

    private fun admit(
        conn: Connection,
        before: List<GroupMember>,
        next: List<GroupMember>,
    ) {
        val accounts = next.accounts() - before.accounts()
        if (accounts.isNotEmpty() && refused.among(conn, accounts).isNotEmpty()) throw AccountDeletedException()
        val known = before.map { it.id }
        for (player in next.filter { it.id !in known }.map { it.player }) {
            conn.run("SELECT pg_advisory_xact_lock(hashtext(?))") { setString(1, "groups:${player.key()}") }
            val groups =
                conn.query(
                    "SELECT count(*) FROM friend_group_members WHERE ${player.column()} = ?",
                    { setObject(1, player.key()) },
                ) { getInt(1) }
            if (groups.single() >= FriendGroup.MAX_PER_PLAYER) throw TooManyGroupsException()
        }
    }

    private fun List<GroupMember>.accounts(): Set<UserId> = mapNotNull { (it.player as? GroupPlayer.Account)?.userId }.toSet()

    private fun insert(
        conn: Connection,
        groupId: GroupId,
        member: GroupMember,
    ) {
        try {
            conn.run(
                "INSERT INTO friend_group_members (id, group_id, user_id, session_id, pseudonym, joined_at, seen_on, is_creator) " +
                    "VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            ) {
                setObject(1, member.id.value)
                setObject(2, groupId.value)
                setObject(3, member.player.key().takeIf { member.player is GroupPlayer.Account }, Types.OTHER)
                setObject(4, member.player.key().takeIf { member.player is GroupPlayer.Guest }, Types.OTHER)
                setString(5, member.pseudonym.value)
                setTimestamp(6, Timestamp.from(member.joinedAt))
                setObject(7, member.seenOn)
                setBoolean(8, member.isCreator)
            }
        } catch (e: SQLException) {
            throw if (member.player is GroupPlayer.Guest && e.sqlState == FOREIGN_KEY_VIOLATION) GuestForgottenException() else e
        }
        for ((day, time) in member.finishes) {
            conn.run("INSERT INTO friend_group_finishes (member_id, day, seconds) VALUES (?, ?, ?)") {
                setObject(1, member.id.value)
                setObject(2, day)
                setObject(3, time?.seconds, Types.INTEGER)
            }
        }
    }

    private fun Connection.groups(
        which: String,
        bind: PreparedStatement.() -> Unit,
    ): List<FriendGroup> =
        query("SELECT * FROM friend_groups $which", bind) {
            val id = GroupId(uuid("id"))
            val code = GroupCode(getString("code"))
            val name = GroupName.stored(getString("name"))
            val lastDay = getObject("last_day", LocalDate::class.java)
            val memory = GroupMemory(getInt("minis_finished"), lastDay, getInt("run"), getInt("run_before_gap"))
            id to { members: List<GroupMember> -> FriendGroup(id, code, name, members, memory) }
        }.mapNotNull { (id, group) -> members(id).takeIf { it.isNotEmpty() }?.let(group) }

    private fun Connection.members(id: GroupId): List<GroupMember> {
        val ofGroup: PreparedStatement.() -> Unit = { setObject(1, id.value) }
        val finishes =
            query(
                "SELECT f.* FROM friend_group_finishes f JOIN friend_group_members m ON m.id = f.member_id WHERE m.group_id = ?",
                ofGroup,
            ) {
                uuid("member_id") to (getObject("day", LocalDate::class.java) to (getObject("seconds") as Int?)?.let(::FinishTime))
            }.groupBy({ it.first }, { it.second })
        return query("SELECT * FROM friend_group_members WHERE group_id = ? ORDER BY joined_at, id", ofGroup) {
            GroupMember(
                id = GroupMemberId(uuid("id")),
                player =
                    getString("user_id")?.let { GroupPlayer.Account(UserId(it)) }
                        ?: GroupPlayer.Guest(SessionId(getString("session_id"))),
                pseudonym = Pseudonym(getString("pseudonym")),
                joinedAt = getTimestamp("joined_at").toInstant(),
                seenOn = getObject("seen_on", LocalDate::class.java),
                isCreator = getBoolean("is_creator"),
                finishes = finishes[uuid("id")].orEmpty().toMap(),
            )
        }
    }

    private fun GroupPlayer.column(): String = if (this is GroupPlayer.Account) "user_id" else "session_id"

    private fun GroupPlayer.key(): UUID =
        when (this) {
            is GroupPlayer.Account -> UUID.fromString(userId.value)
            is GroupPlayer.Guest -> UUID.fromString(sessionId.value)
        }

    private fun ResultSet.uuid(column: String): UUID = getObject(column, UUID::class.java)

    private fun Connection.run(
        sql: String,
        bind: PreparedStatement.() -> Unit,
    ) = prepareStatement(sql).use {
        it.bind()
        it.execute()
    }

    private fun <T> Connection.query(
        sql: String,
        bind: PreparedStatement.() -> Unit,
        read: ResultSet.() -> T,
    ): List<T> =
        prepareStatement(sql).use { ps ->
            ps.bind()
            ps.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.read()) } }
        }

    /** Several statements see one moment: the members of a group may leave between two of them. */
    private suspend fun <T> snapshot(read: (Connection) -> T): T =
        transaction { conn ->
            conn.run("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ") {}
            read(conn)
        }

    private suspend fun <T> transaction(block: (Connection) -> T): T =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    block(conn).also { conn.commit() }
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    private companion object {
        const val FOREIGN_KEY_VIOLATION = "23503"
    }
}
