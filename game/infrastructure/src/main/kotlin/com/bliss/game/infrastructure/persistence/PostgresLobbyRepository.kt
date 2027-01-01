package com.bliss.game.infrastructure.persistence

import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.ClaimOutcome
import com.bliss.game.application.ports.EraseSessionResult
import com.bliss.game.application.ports.IdleLobbies
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.RaceRepository
import com.bliss.game.application.ports.RelinquishOutcome
import com.bliss.game.domain.BlockCell
import com.bliss.game.domain.CellEntry
import com.bliss.game.domain.DefinitionCell
import com.bliss.game.domain.GameArrow
import com.bliss.game.domain.GameCell
import com.bliss.game.domain.GameClue
import com.bliss.game.domain.GameClueDirection
import com.bliss.game.domain.GameDefinitionClue
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LetterCell
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.LobbyTitle
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.domain.signedIn
import com.bliss.game.domain.signedOut
import com.bliss.game.domain.withoutDeleted
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.EncodeDefault
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonClassDiscriminator
import org.postgresql.util.PGobject
import java.sql.Connection
import java.sql.ResultSet
import java.sql.Timestamp
import java.sql.Types
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

private const val FOUND_BY =
    "game_payload->'lockedPositions' @> jsonb_build_array(jsonb_build_object('lockedBy', CAST(? AS text)))"

/**
 * Postgres-backed [LobbyRepository]. JDBC via Hikari. The atomicity contract
 * the in-memory adapter promises with a per-lobby [java.util.concurrent.locks.ReentrantLock]
 * is preserved here via `SELECT ... FOR UPDATE` inside a transaction, per ADR-0039.
 *
 * Children (`lobby_players`, `lobby_cell_entries`) are full-rewritten on every
 * save/mutate. Lobbies cap at 8 players and a bounded grid size, so the
 * DELETE+INSERT pattern is cheap and avoids the diff-and-upsert complexity
 * that JDBC without an ORM would otherwise require.
 *
 * `mutate(id, mutator)` semantics:
 *   - mutator returns Lobby → UPDATE parent + rewrite children, return new state.
 *   - mutator returns null   → DELETE the lobby (children cascade), return null.
 *   - mutator throws         → ROLLBACK and rethrow.
 *
 * `game_payload` JSONB stores the GameSession projection sans entries; entries
 * live in `lobby_cell_entries` for join-and-hydrate.
 */
class PostgresLobbyRepository(
    private val ds: DataSource,
    private val json: Json =
        Json {
            ignoreUnknownKeys = true
            encodeDefaults = true
        },
) : LobbyRepository,
    RaceRepository {
    private val raceGrids = PostgresRaceGrids(json)
    private val refused = PostgresRefusedAccounts(ds)

    override suspend fun findById(id: LobbyId): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                loadLobby(conn, id)
            }
        }

    override suspend fun findByCode(code: LobbyCode): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                val id = selectIdByCode(conn, code) ?: return@withContext null
                loadLobby(conn, id)
            }
        }

    // Filters to IN_PROGRESS + COMPLETED so WAITING (un-started) lobbies do not
    // appear in the "Mes parties" listing — see ADR-0039 amendment 2026-05-12.
    // WAITING lobbies remain reachable via direct URL / invite code.
    override suspend fun findBySessionId(sessionId: SessionId): List<Lobby> =
        withContext(Dispatchers.IO) {
            if (sessionId.isReserved()) return@withContext emptyList()
            ds.connection.use { conn ->
                val ids = mutableListOf<LobbyId>()
                // owner arm keeps lobby visible after leave-grace drops owner from lobby_players (ADR-0039).
                conn
                    .prepareStatement(
                        "SELECT l.id FROM lobbies l " +
                            "WHERE ((l.owner_session_id = ? AND l.owner_user_id IS NULL) OR EXISTS (" +
                            "  SELECT 1 FROM lobby_players lp " +
                            "  WHERE lp.lobby_id = l.id AND lp.session_id = ? AND lp.user_id IS NULL" +
                            ")) " +
                            "AND l.state IN ('IN_PROGRESS', 'COMPLETED') " +
                            "ORDER BY l.last_activity_at DESC",
                    ).use { ps ->
                        val sidUuid = UUID.fromString(sessionId.value)
                        ps.setObject(1, sidUuid)
                        ps.setObject(2, sidUuid)
                        ps.executeQuery().use { rs ->
                            while (rs.next()) ids += LobbyId(rs.getString("id"))
                        }
                    }
                ids.mapNotNull { loadLobby(conn, it) }
            }
        }

    // ADR-0066 amendment 2026-07-05: owner arm mirrors findBySessionId so a lobby stays visible after the leave-grace drops the owner's seat.
    override suspend fun findByUserId(userId: UserId): List<Lobby> =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                val ids = mutableListOf<LobbyId>()
                conn
                    .prepareStatement(
                        "SELECT l.id FROM lobbies l " +
                            "WHERE (l.owner_user_id = ? OR EXISTS (" +
                            "  SELECT 1 FROM lobby_players lp " +
                            "  WHERE lp.lobby_id = l.id AND lp.user_id = ?" +
                            ")) " +
                            "AND l.state IN ('IN_PROGRESS', 'COMPLETED') " +
                            "ORDER BY l.last_activity_at DESC",
                    ).use { ps ->
                        val uidUuid = UUID.fromString(userId.value)
                        ps.setObject(1, uidUuid)
                        ps.setObject(2, uidUuid)
                        ps.executeQuery().use { rs ->
                            while (rs.next()) ids += LobbyId(rs.getString("id"))
                        }
                    }
                ids.mapNotNull { loadLobby(conn, it) }
            }
        }

    override suspend fun save(lobby: Lobby): Lobby =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val saved = admitted(conn, null, lobby)
                    upsertLobby(conn, saved)
                    rewriteChildren(conn, saved)
                    conn.commit()
                    saved
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    /** Asked once [conn] holds the lobby, and until it commits: see [PostgresRefusedAccounts]. */
    private fun admitted(
        conn: Connection,
        before: Lobby?,
        next: Lobby,
    ): Lobby = next.withoutDeleted(before) { refused.among(conn, it) } ?: throw AccountDeletedException()

    override suspend fun refuseAccount(
        userId: UserId,
        now: Instant,
    ) = refused.add(userId, now)

    override suspend fun forgetRefusedAccounts(cutoff: Instant): Int = refused.forget(cutoff)

    override suspend fun mutate(
        id: LobbyId,
        mutator: (Lobby) -> Lobby?,
    ): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val current =
                        lockAndLoad(conn, id) ?: run {
                            conn.rollback()
                            return@withContext null
                        }
                    val next = mutator(current)?.let { admitted(conn, current, it) }
                    if (next == null) {
                        deleteLobbyRow(conn, id)
                        conn.commit()
                        null
                    } else {
                        upsertLobby(conn, next)
                        rewriteChildren(conn, next)
                        raceGrids.follow(conn, current, next)
                        conn.commit()
                        next
                    }
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    override suspend fun mutateRace(
        id: LobbyId,
        mutator: (Race) -> Race?,
    ): Race? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val current = lockAndLoad(conn, id)?.takeIf { it.mode == LobbyMode.RACE }?.let { raceGrids.load(conn, it) }
                    val next = current?.let(mutator)
                    if (next == null) {
                        conn.rollback()
                    } else {
                        upsertLobby(conn, next.lobby)
                        rewriteChildren(conn, next.lobby)
                        raceGrids.replace(conn, current, next)
                        conn.commit()
                    }
                    next
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    override suspend fun delete(id: LobbyId) {
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                deleteLobbyRow(conn, id)
            }
        }
    }

    // ADR-0098 §2: upsert excludes owner_user_id (write-once) - relinquish/claim need a dedicated UPDATE, not mutate.
    override suspend fun relinquishOwnership(
        id: LobbyId,
        sessionId: SessionId,
        userId: UserId?,
        now: Instant,
    ): RelinquishOutcome =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val current =
                        lockAndLoad(conn, id) ?: run {
                            conn.rollback()
                            return@withContext RelinquishOutcome.LobbyNotFound
                        }
                    if (!current.isCurrentOwner(sessionId, userId)) {
                        conn.rollback()
                        return@withContext RelinquishOutcome.NotOwner
                    }
                    conn
                        .prepareStatement(
                            "UPDATE lobbies SET owner_user_id = NULL, last_activity_at = ? WHERE id = ?",
                        ).use { ps ->
                            ps.setTimestamp(1, Timestamp.from(now))
                            ps.setString(2, id.value)
                            ps.executeUpdate()
                        }
                    conn
                        .prepareStatement(
                            "DELETE FROM lobby_players WHERE lobby_id = ? AND session_id = ?",
                        ).use { ps ->
                            // The owner may quit from another device than the one their seat was last joined with.
                            val seat = current.players[PlayerId.of(current.ownerUserId, sessionId)]
                            ps.setString(1, id.value)
                            ps.setObject(2, UUID.fromString((seat?.sessionId ?: sessionId).value))
                            ps.executeUpdate()
                        }
                    val reloaded = loadLobby(conn, id)!!
                    raceGrids.follow(conn, current, reloaded)
                    // ADR-0055/0098: relinquishing a solo game leaves an ownerless empty ghost -- delete it now, children cascade.
                    if (reloaded.isDefunct()) deleteLobbyRow(conn, id)
                    conn.commit()
                    RelinquishOutcome.Relinquished(reloaded)
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    // ADR-0098 §2 (2026-07-08 amendment): REST relinquish authorizes by owner_user_id, drops the seat by owner_session_id; same upsert-bypass rationale as relinquishOwnership.
    override suspend fun relinquishOwnershipByUser(
        id: LobbyId,
        userId: UserId,
        now: Instant,
    ): RelinquishOutcome =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val current =
                        lockAndLoad(conn, id) ?: run {
                            conn.rollback()
                            return@withContext RelinquishOutcome.LobbyNotFound
                        }
                    if (current.ownerUserId != userId) {
                        conn.rollback()
                        return@withContext RelinquishOutcome.NotOwner
                    }
                    conn
                        .prepareStatement(
                            "UPDATE lobbies SET owner_user_id = NULL, last_activity_at = ? WHERE owner_user_id = ? AND id = ?",
                        ).use { ps ->
                            ps.setTimestamp(1, Timestamp.from(now))
                            ps.setObject(2, UUID.fromString(userId.value))
                            ps.setString(3, id.value)
                            ps.executeUpdate()
                        }
                    conn
                        .prepareStatement(
                            "DELETE FROM lobby_players WHERE lobby_id = ? AND session_id = ?",
                        ).use { ps ->
                            ps.setString(1, id.value)
                            ps.setObject(2, UUID.fromString(current.ownerSessionId.value))
                            ps.executeUpdate()
                        }
                    val reloaded = loadLobby(conn, id)!!
                    raceGrids.follow(conn, current, reloaded)
                    // ADR-0055/0098: a REST relinquish of a solo game leaves an ownerless empty ghost -- delete it now.
                    if (reloaded.isDefunct()) deleteLobbyRow(conn, id)
                    conn.commit()
                    RelinquishOutcome.Relinquished(reloaded)
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    override suspend fun claimOwnership(
        id: LobbyId,
        sessionId: SessionId,
        userId: UserId,
        now: Instant,
    ): ClaimOutcome =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val current =
                        lockAndLoad(conn, id) ?: run {
                            conn.rollback()
                            return@withContext ClaimOutcome.LobbyNotFound
                        }
                    if (!current.hasJoined(PlayerId.of(userId, sessionId))) {
                        conn.rollback()
                        return@withContext ClaimOutcome.NotPresentInLobby
                    }
                    if (!current.isOwnerless()) {
                        conn.rollback()
                        return@withContext ClaimOutcome.AlreadyOwned
                    }
                    conn
                        .prepareStatement(
                            "UPDATE lobbies SET owner_user_id = ?, owner_session_id = ?, last_activity_at = ? WHERE id = ?",
                        ).use { ps ->
                            ps.setObject(1, UUID.fromString(userId.value))
                            ps.setObject(2, UUID.fromString(sessionId.value))
                            ps.setTimestamp(3, Timestamp.from(now))
                            ps.setString(4, id.value)
                            ps.executeUpdate()
                        }
                    val reloaded = loadLobby(conn, id)!!
                    conn.commit()
                    ClaimOutcome.Claimed(reloaded)
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    /**
     * RGPD Article 17 erasure (ADR-0055). Single transaction, all affected
     * lobbies locked upfront with `SELECT ... FOR UPDATE` ordered by id to
     * prevent dead-locks against concurrent eraseSession or mutate calls.
     *
     * A lobby the session has left but that still names it, by its letters, its
     * words or as the last host, only loses that name.
     *
     * The three rules applied per lobby:
     *  1. Owner + sole player → DELETE the row (children cascade).
     *  2. Owner + others      → vacate to ownerless: NULL owner_user_id and
     *                           point owner_session_id at the anon sentinel
     *                           (ADR-0098 §3), DELETE the playership, NULL out
     *                           cell-entry attribution and drop `lockedBy` from
     *                           the words found (anonymise).
     *  3. Non-owner           → DELETE the playership, anonymise as in 2.
     */
    override suspend fun eraseSession(
        sessionId: SessionId,
        userId: UserId?,
    ): EraseSessionResult =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    val result = eraseInTransaction(conn, sessionId, userId)
                    conn.commit()
                    result
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    private fun eraseInTransaction(
        conn: Connection,
        sessionId: SessionId,
        userId: UserId?,
    ): EraseSessionResult {
        val userUuid = userId?.let { UUID.fromString(it.value) }
        val sessionUuid = UUID.fromString(sessionId.value)
        // Snapshot + lock the set of affected lobbies in deterministic order
        // so two concurrent erasures (different sessionIds touching overlapping
        // lobbies) cannot deadlock by acquiring locks in opposite orders.
        val lobbyIds = mutableListOf<LobbyId>()
        val held = "session_id = ? AND (user_id IS NULL OR user_id = ?)"
        conn
            .prepareStatement(
                "SELECT l.id FROM lobbies l WHERE l.id IN (" +
                    "SELECT lobby_id FROM lobby_players WHERE $held " +
                    "UNION SELECT lobby_id FROM race_grids WHERE $held " +
                    "UNION SELECT lobby_id FROM lobby_cell_entries WHERE written_by_session_id = ? " +
                    "UNION SELECT id FROM lobbies WHERE owner_session_id = ? AND owner_user_id IS NULL) " +
                    "ORDER BY l.id FOR UPDATE OF l",
            ).use { ps ->
                for (first in listOf(1, 3)) {
                    ps.setObject(first, sessionUuid)
                    ps.setObject(first + 1, userUuid, Types.OTHER)
                }
                for (named in 5..6) ps.setObject(named, sessionUuid)
                ps.executeQuery().use { rs ->
                    while (rs.next()) lobbyIds += LobbyId(rs.getString("id"))
                }
            }
        raceGrids.erase(conn, held, sessionUuid, userUuid)
        if (lobbyIds.isEmpty()) return EraseSessionResult.Empty

        var deletedLobbies = 0
        var vacatedLobbies = 0
        var removedPlayerships = 0
        var anonymisedEntries = 0
        for (id in lobbyIds) {
            // Read under the row lock: a seat may have changed hands while this transaction waited for it.
            val seats = seatUsers(conn, id)
            val seated = sessionUuid in seats
            val seatUser = seats[sessionUuid]
            if (seatUser != null && seatUser != userUuid) continue
            val (owner, ownerUser) = owners(conn, id) ?: continue
            val alreadyOwnerless = ownerUser == null
            val ownsLobby = if (ownerUser == null) owner == sessionUuid else seated && ownerUser == userUuid
            // Erase empties a lobby nobody will own (sole owner or already-ownerless) -> cascade-delete (ADR-0055/0098).
            if ((seats - sessionUuid).isEmpty() && (ownsLobby || alreadyOwnerless)) {
                conn.prepareStatement("DELETE FROM lobbies WHERE id = ?").use { ps ->
                    ps.setString(1, id.value)
                    ps.executeUpdate()
                }
                deletedLobbies += 1
                continue
            }
            // Rules 2 + 3: remove the playership.
            val playerRowsDeleted =
                conn
                    .prepareStatement(
                        "DELETE FROM lobby_players WHERE lobby_id = ? AND $held",
                    ).use { ps ->
                        ps.setString(1, id.value)
                        ps.setObject(2, sessionUuid)
                        ps.setObject(3, userUuid, Types.OTHER)
                        ps.executeUpdate()
                    }
            removedPlayerships += playerRowsDeleted
            // Anonymise this session's cell entries: count + NULL out the FK in one statement.
            anonymisedEntries +=
                conn
                    .prepareStatement(
                        "UPDATE lobby_cell_entries SET written_by_session_id = NULL " +
                            "WHERE lobby_id = ? AND written_by_session_id = ?",
                    ).use { ps ->
                        ps.setString(1, id.value)
                        ps.setObject(2, sessionUuid)
                        ps.executeUpdate()
                    }
            // The account keeps its words while it holds another seat here.
            listOfNotNull(
                sessionUuid,
                userUuid.takeIf { it !in (seats - sessionUuid).values },
            ).forEach { credit(conn, id, it, heir = null) }
            // Rule 2 (ADR-0098 §3): vacate to ownerless - owner_user_id cleared, owner_session_id set to the anon sentinel.
            if (ownsLobby) {
                conn
                    .prepareStatement(
                        "UPDATE lobbies SET owner_session_id = ?, owner_user_id = NULL WHERE id = ?",
                    ).use { ps ->
                        ps.setObject(1, UUID.fromString(SessionId.ANON.value))
                        ps.setString(2, id.value)
                        ps.executeUpdate()
                    }
                vacatedLobbies += 1
            }
        }
        return EraseSessionResult(deletedLobbies, vacatedLobbies, removedPlayerships, anonymisedEntries)
    }

    /** The words that [finder] has found become words of [heir]; a cell without `lockedBy` reads as found by [PlayerId.ANON]. */
    private fun credit(
        conn: Connection,
        id: LobbyId,
        finder: UUID,
        heir: UUID?,
    ): Boolean =
        conn
            .prepareStatement(
                "UPDATE lobbies SET game_payload = jsonb_set(game_payload, '{lockedPositions}', (" +
                    "SELECT jsonb_agg(CASE WHEN cell->>'lockedBy' = ? " +
                    "THEN jsonb_strip_nulls(cell || jsonb_build_object('lockedBy', CAST(? AS text))) ELSE cell END ORDER BY n) " +
                    "FROM jsonb_array_elements(game_payload->'lockedPositions') WITH ORDINALITY AS cells(cell, n))) " +
                    "WHERE id = ? AND $FOUND_BY",
            ).use { ps ->
                ps.setString(1, finder.toString())
                ps.setString(2, heir?.toString())
                ps.setString(3, id.value)
                ps.setString(4, finder.toString())
                ps.executeUpdate() > 0
            }

    /** The owner's session and account; no account marks a relinquished/vacated (ownerless) lobby (ADR-0098). */
    private fun owners(
        conn: Connection,
        id: LobbyId,
    ): Pair<UUID, UUID?>? =
        conn.prepareStatement("SELECT owner_session_id, owner_user_id FROM lobbies WHERE id = ?").use { ps ->
            ps.setString(1, id.value)
            ps.executeQuery().use { rs ->
                if (rs.next()) rs.getObject(1, UUID::class.java) to rs.getObject(2, UUID::class.java) else null
            }
        }

    /** The seats by session, each with its account if any. */
    private fun seatUsers(
        conn: Connection,
        id: LobbyId,
    ): Map<UUID, UUID?> =
        conn.prepareStatement("SELECT session_id, user_id FROM lobby_players WHERE lobby_id = ?").use { ps ->
            ps.setString(1, id.value)
            ps.executeQuery().use { rs ->
                buildMap { while (rs.next()) put(rs.getObject(1, UUID::class.java), rs.getObject(2, UUID::class.java)) }
            }
        }

    override suspend fun findWaitingByOwnerSession(ownerSessionId: SessionId): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                val id =
                    conn
                        .prepareStatement(
                            "SELECT id FROM lobbies " +
                                "WHERE state = 'WAITING' AND owner_session_id = ? LIMIT 1",
                        ).use { ps ->
                            ps.setObject(1, UUID.fromString(ownerSessionId.value))
                            ps.executeQuery().use { rs ->
                                if (rs.next()) LobbyId(rs.getString("id")) else null
                            }
                        } ?: return@withContext null
                loadLobby(conn, id)
            }
        }

    override suspend fun findWaitingByOwnerUser(userId: UserId): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                val id =
                    conn
                        .prepareStatement(
                            "SELECT l.id FROM lobbies l " +
                                "JOIN lobby_players lp ON lp.lobby_id = l.id AND lp.session_id = l.owner_session_id " +
                                "WHERE l.state = 'WAITING' AND lp.user_id = ? LIMIT 1",
                        ).use { ps ->
                            ps.setObject(1, UUID.fromString(userId.value))
                            ps.executeQuery().use { rs ->
                                if (rs.next()) LobbyId(rs.getString("id")) else null
                            }
                        } ?: return@withContext null
                loadLobby(conn, id)
            }
        }

    // ADR-0098 §1: sticky active-game quota keyed on owner_user_id directly (not the owner-seat join),
    // so a disconnected owner still counts; WAITING or IN_PROGRESS is "active".
    override suspend fun findActiveByOwnerUser(userId: UserId): Lobby? =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                val id =
                    conn
                        .prepareStatement(
                            "SELECT id FROM lobbies " +
                                "WHERE owner_user_id = ? AND state IN ('WAITING', 'IN_PROGRESS') LIMIT 1",
                        ).use { ps ->
                            ps.setObject(1, UUID.fromString(userId.value))
                            ps.executeQuery().use { rs ->
                                if (rs.next()) LobbyId(rs.getString("id")) else null
                            }
                        } ?: return@withContext null
                loadLobby(conn, id)
            }
        }

    override suspend fun findIdle(
        kind: IdleLobbies,
        cutoff: Instant,
    ): List<LobbyId> =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.prepareStatement("SELECT l.id FROM lobbies l WHERE ${idle(kind)}").use { ps ->
                    ps.setTimestamp(1, Timestamp.from(cutoff))
                    ps.executeQuery().use { rs -> buildList { while (rs.next()) add(LobbyId(rs.getString("id"))) } }
                }
            }
        }

    override suspend fun deleteIdle(
        id: LobbyId,
        kind: IdleLobbies,
        cutoff: Instant,
    ): Boolean =
        withContext(Dispatchers.IO) {
            ds.connection.use { conn ->
                conn.autoCommit = false
                try {
                    // Locked by a statement of its own, so that the next one sees the seats as whoever held the lock left them.
                    conn.prepareStatement("SELECT 1 FROM lobbies WHERE id = ? FOR UPDATE").use { ps ->
                        ps.setString(1, id.value)
                        ps.executeQuery().close()
                    }
                    val deleted =
                        conn.prepareStatement("DELETE FROM lobbies l WHERE ${idle(kind)} AND l.id = ?").use { ps ->
                            ps.setTimestamp(1, Timestamp.from(cutoff))
                            ps.setString(2, id.value)
                            ps.executeUpdate() > 0
                        }
                    conn.commit()
                    deleted
                } catch (e: Exception) {
                    conn.rollback()
                    throw e
                } finally {
                    conn.autoCommit = true
                }
            }
        }

    /** [IdleLobbies.covers] in SQL. */
    private fun idle(kind: IdleLobbies): String =
        "l.last_activity_at <= ? AND " +
            when (kind) {
                IdleLobbies.WAITING -> "l.state = 'WAITING'"
                IdleLobbies.COMPLETED ->
                    "l.state = 'COMPLETED' AND l.owner_user_id IS NULL AND NOT EXISTS " +
                        "(SELECT 1 FROM lobby_players p WHERE p.lobby_id = l.id AND p.user_id IS NOT NULL)"
                IdleLobbies.OWNERLESS -> "l.state <> 'COMPLETED' AND l.owner_user_id IS NULL"
                IdleLobbies.IN_PROGRESS -> "l.state = 'IN_PROGRESS'"
            }

    // Runs on the advisory-locked [conn] from LobbyWriteCoordinator, as the two moves below.
    override suspend fun rebindAnonSeats(
        conn: Connection,
        anonSessionId: SessionId,
        userId: UserId,
        newPseudonym: Pseudonym,
        only: LobbyId?,
    ): Set<LobbyId> =
        moveSeats(
            conn,
            "session_id = ? AND user_id IS NULL",
            anonSessionId.value,
            { it.signedIn(anonSessionId, userId, newPseudonym) },
            only,
        ) { it.signedIn(anonSessionId, userId, newPseudonym) }

    override suspend fun unbindUserSeats(
        conn: Connection,
        userId: UserId,
        anonPseudonym: Pseudonym,
    ): Set<LobbyId> =
        moveSeats(
            conn,
            "user_id = ?",
            userId.value,
            { race -> race.signedOut(userId, anonPseudonym) { raceGrids.isProved(conn, it) } },
        ) { it.signedOut(userId, anonPseudonym) }

    // ADR-0049 user.deleted: the seat stays, under a replacement name and without the account, which owns nothing any more.
    override suspend fun anonymizeUserSeats(
        conn: Connection,
        userId: UserId,
        replacementPseudonym: Pseudonym,
        now: Instant,
    ): Set<LobbyId> {
        val account = UUID.fromString(userId.value)
        val named =
            lockLobbies(conn, "${heldBy("user_id = ?")} UNION SELECT id FROM lobbies WHERE owner_user_id = ? OR $FOUND_BY", account)
        // All in SQL: a game that no longer reads must not stop the deletion.
        val released = releaseOwned(conn, account, now)
        val seats = giveUpSeats(conn, account, replacementPseudonym)
        val raced = raceGrids.forget(conn, account)
        return released + seats.keys + raced + named.filter { credit(conn, it, account, seats[it]) }
    }

    /** The seats of [account] become guest seats, none of which is the last host; returns their sessions. */
    private fun giveUpSeats(
        conn: Connection,
        account: UUID,
        replacement: Pseudonym,
    ): Map<LobbyId, UUID> {
        val seats =
            conn
                .prepareStatement(
                    "UPDATE lobby_players SET user_id = NULL, pseudonym = ? WHERE user_id = ? RETURNING lobby_id, session_id",
                ).use { ps ->
                    ps.setString(1, replacement.value)
                    ps.setObject(2, account)
                    ps.executeQuery().use { rs ->
                        buildMap { while (rs.next()) put(LobbyId(rs.getString(1)), rs.getObject(2, UUID::class.java)) }
                    }
                }
        conn
            .prepareStatement(
                "UPDATE lobbies SET owner_session_id = ? WHERE id = ? AND owner_session_id = ? AND owner_user_id IS NULL",
            ).use { ps ->
                for ((id, session) in seats) {
                    ps.setObject(1, UUID.fromString(SessionId.ANON.value))
                    ps.setString(2, id.value)
                    ps.setObject(3, session)
                    ps.addBatch()
                }
                ps.executeBatch()
            }
        return seats
    }

    /** Deletes the lobbies of [account] where nobody else has a seat, and leaves the others without an owner. */
    private fun releaseOwned(
        conn: Connection,
        account: UUID,
        now: Instant,
    ): Set<LobbyId> {
        val released = mutableSetOf<LobbyId>()
        conn
            .prepareStatement(
                "DELETE FROM lobbies l WHERE l.owner_user_id = ? AND NOT EXISTS " +
                    "(SELECT 1 FROM lobby_players p WHERE p.lobby_id = l.id AND p.user_id IS DISTINCT FROM ?) RETURNING l.id",
            ).use { ps ->
                ps.setObject(1, account)
                ps.setObject(2, account)
                ps.executeQuery().use { rs -> while (rs.next()) released += LobbyId(rs.getString("id")) }
            }
        conn
            .prepareStatement(
                "UPDATE lobbies SET owner_user_id = NULL, owner_session_id = ?, last_activity_at = ? WHERE owner_user_id = ? RETURNING id",
            ).use { ps ->
                ps.setObject(1, UUID.fromString(SessionId.ANON.value))
                ps.setTimestamp(2, Timestamp.from(now))
                ps.setObject(3, account)
                ps.executeQuery().use { rs -> while (rs.next()) released += LobbyId(rs.getString("id")) }
            }
        return released
    }

    // ADR-0049 user.renamed: refresh pseudonym only; WHERE excludes already-renamed rows so retry returns empty.
    override suspend fun refreshUserPseudonym(
        conn: Connection,
        userId: UserId,
        newPseudonym: Pseudonym,
    ): Set<LobbyId> {
        // Locked before the update: a lobby being saved would write the old name back, and two transactions could deadlock.
        val locked = mutableListOf<String>()
        conn
            .prepareStatement(
                "SELECT l.id FROM lobbies l " +
                    "WHERE l.id IN (SELECT lobby_id FROM lobby_players WHERE user_id = ? " +
                    "UNION SELECT lobby_id FROM race_grids WHERE user_id = ?) " +
                    "ORDER BY l.id FOR UPDATE OF l",
            ).use { ps ->
                ps.setObject(1, UUID.fromString(userId.value))
                ps.setObject(2, UUID.fromString(userId.value))
                ps.executeQuery().use { rs ->
                    while (rs.next()) locked += rs.getString("id")
                }
            }
        val touched = mutableSetOf<LobbyId>()
        conn
            .prepareStatement(
                "UPDATE lobby_players SET pseudonym = ? " +
                    "WHERE user_id = ? AND pseudonym <> ? AND lobby_id = ANY(?) " +
                    "RETURNING lobby_id",
            ).use { ps ->
                ps.setString(1, newPseudonym.value)
                ps.setObject(2, UUID.fromString(userId.value))
                ps.setString(3, newPseudonym.value)
                ps.setArray(4, conn.createArrayOf("text", locked.toTypedArray()))
                ps.executeQuery().use { rs ->
                    while (rs.next()) touched += LobbyId(rs.getString("lobby_id"))
                }
            }
        return touched + raceGrids.rename(conn, locked, userId, newPseudonym)
    }

    // ---- internals -----------------------------------------------------

    private fun heldBy(seatFilter: String) =
        "SELECT lobby_id FROM lobby_players WHERE $seatFilter UNION SELECT lobby_id FROM race_grids WHERE $seatFilter"

    /** Locks in id order, as eraseInTransaction does, so that two moves cannot deadlock. [key] is every parameter of [ids]. */
    private fun lockLobbies(
        conn: Connection,
        ids: String,
        key: UUID,
        only: LobbyId? = null,
    ): List<LobbyId> =
        conn
            .prepareStatement(
                "SELECT l.id FROM lobbies l WHERE l.id = COALESCE(?, l.id) AND l.id IN ($ids) ORDER BY l.id FOR UPDATE OF l",
            ).use { ps ->
                ps.setString(1, only?.value)
                repeat(ids.count { it == '?' }) { ps.setObject(it + 2, key) }
                ps.executeQuery().use { rs -> buildList { while (rs.next()) add(LobbyId(rs.getString("id"))) } }
            }

    private fun moveSeats(
        conn: Connection,
        seatFilter: String,
        seatKey: String,
        moveRace: (Race) -> Race?,
        only: LobbyId? = null,
        move: (Lobby) -> Lobby?,
    ): Set<LobbyId> {
        val ids = lockLobbies(conn, heldBy(seatFilter), UUID.fromString(seatKey), only)
        val touched = mutableSetOf<LobbyId>()
        for (id in ids) {
            val current = loadLobby(conn, id) ?: continue
            val race = if (current.mode == LobbyMode.RACE) raceGrids.load(conn, current) else null
            val movedRace = race?.let(moveRace)
            val next = (if (race == null) move(current) else movedRace?.lobby)?.let { admitted(conn, current, it) } ?: continue
            upsertLobby(conn, next)
            rewriteChildren(conn, next)
            if (race != null && movedRace != null) raceGrids.replace(conn, race, movedRace)
            touched += id
        }
        return touched
    }

    private fun selectIdByCode(
        conn: Connection,
        code: LobbyCode,
    ): LobbyId? =
        conn.prepareStatement("SELECT id FROM lobbies WHERE code = ?").use { ps ->
            ps.setString(1, code.value)
            ps.executeQuery().use { rs ->
                if (rs.next()) LobbyId(rs.getString("id")) else null
            }
        }

    private fun loadLobby(
        conn: Connection,
        id: LobbyId,
    ): Lobby? =
        conn
            .prepareStatement(
                "SELECT id, code, owner_session_id, owner_user_id, state, grid_width, grid_height, " +
                    "title, game_payload, last_activity_at, completed_at, mode " +
                    "FROM lobbies WHERE id = ?",
            ).use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().use { rs ->
                    if (!rs.next()) null else hydrate(conn, rs)
                }
            }

    private fun lockAndLoad(
        conn: Connection,
        id: LobbyId,
    ): Lobby? =
        conn
            .prepareStatement(
                "SELECT id, code, owner_session_id, owner_user_id, state, grid_width, grid_height, " +
                    "title, game_payload, last_activity_at, completed_at, mode " +
                    "FROM lobbies WHERE id = ? FOR UPDATE",
            ).use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().use { rs ->
                    if (!rs.next()) null else hydrate(conn, rs)
                }
            }

    private fun hydrate(
        conn: Connection,
        rs: ResultSet,
    ): Lobby {
        val id = LobbyId(rs.getString("id"))
        val players = loadPlayers(conn, id)
        val entries = loadEntries(conn, id)
        val payloadJson = rs.getString("game_payload")
        val game = payloadJson?.let { decodeGameSession(id, it, entries) }
        return Lobby(
            id = id,
            code = LobbyCode(rs.getString("code")),
            ownerSessionId = SessionId(rs.getObject("owner_session_id", UUID::class.java).toString()),
            ownerUserId = rs.getObject("owner_user_id", UUID::class.java)?.let { UserId(it.toString()) },
            state = LobbyLifecycleState.valueOf(rs.getString("state")),
            gridConfig = GridConfig(rs.getInt("grid_width"), rs.getInt("grid_height")),
            title = rs.getString("title")?.let { LobbyTitle(it) },
            players = players,
            game = game,
            lastActivityAt = rs.getTimestamp("last_activity_at").toInstant(),
            mode = LobbyMode.valueOf(rs.getString("mode")),
        )
    }

    // Keyed by playerId = coalesce(user_id, session_id): two device rows of one account collapse to one seat (ADR-0066 (e)).
    private fun loadPlayers(
        conn: Connection,
        id: LobbyId,
    ): Map<PlayerId, Player> {
        val out = LinkedHashMap<PlayerId, Player>()
        conn
            .prepareStatement(
                "SELECT session_id, pseudonym, joined_at, user_id, seat FROM lobby_players " +
                    "WHERE lobby_id = ? ORDER BY seat ASC NULLS LAST, joined_at ASC, session_id ASC",
            ).use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().use { rs ->
                    while (rs.next()) {
                        val sid = SessionId(rs.getObject("session_id", UUID::class.java).toString())
                        val rawUserId = rs.getObject("user_id", UUID::class.java)
                        val player =
                            Player(
                                sessionId = sid,
                                pseudonym = Pseudonym(rs.getString("pseudonym")),
                                joinedAt = rs.getTimestamp("joined_at").toInstant(),
                                userId = rawUserId?.let { UserId(it.toString()) },
                                // No seat: written by the previous version while both were running.
                                seat = rs.getObject("seat") as Int? ?: Lobby.firstFreeSeat(out.values.map { it.seat }),
                            )
                        out[player.playerId] = player
                    }
                }
            }
        return out
    }

    private fun loadEntries(
        conn: Connection,
        id: LobbyId,
    ): Map<Position, CellEntry> {
        val out = HashMap<Position, CellEntry>()
        conn
            .prepareStatement(
                "SELECT row, col, letter, written_by_session_id, written_at " +
                    "FROM lobby_cell_entries WHERE lobby_id = ?",
            ).use { ps ->
                ps.setString(1, id.value)
                ps.executeQuery().use { rs ->
                    while (rs.next()) {
                        val pos = Position(rs.getInt("row"), rs.getInt("col"))
                        val raw = rs.getObject("written_by_session_id", UUID::class.java)
                        // RGPD-anonymised entries (null in the DB per ADR-0039) are
                        // surfaced as the domain SessionId.ANON sentinel so the
                        // existing CellEntry shape (which requires a SessionId)
                        // keeps working. rewriteChildren maps ANON back to NULL
                        // on save so the database column itself stays anonymised.
                        val sid = if (raw == null) SessionId.ANON else SessionId(raw.toString())
                        out[pos] =
                            CellEntry(
                                sessionId = sid,
                                letter = stored(id) { Letter(rs.getString("letter").first()) },
                                writtenAt = rs.getTimestamp("written_at").toInstant(),
                            )
                    }
                }
            }
        return out
    }

    private fun upsertLobby(
        conn: Connection,
        lobby: Lobby,
    ) {
        conn
            .prepareStatement(
                """
                INSERT INTO lobbies
                  (id, code, owner_session_id, owner_user_id, state, grid_width, grid_height,
                   title, game_payload, last_activity_at, completed_at, mode)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO UPDATE SET
                  code             = EXCLUDED.code,
                  owner_session_id = EXCLUDED.owner_session_id,
                  state            = EXCLUDED.state,
                  grid_width       = EXCLUDED.grid_width,
                  grid_height      = EXCLUDED.grid_height,
                  title            = EXCLUDED.title,
                  game_payload     = EXCLUDED.game_payload,
                  last_activity_at = EXCLUDED.last_activity_at,
                  completed_at     = EXCLUDED.completed_at,
                  mode             = EXCLUDED.mode
                """.trimIndent(),
                // owner_user_id excluded from DO UPDATE — write-once at create; a post-leave save must not null it (ADR-0066 amendment 2026-07-05).
            ).use { ps ->
                ps.setString(1, lobby.id.value)
                ps.setString(2, lobby.code.value)
                ps.setObject(3, UUID.fromString(lobby.ownerSessionId.value))
                val ownerUserId = lobby.ownerUserId
                if (ownerUserId != null) ps.setObject(4, UUID.fromString(ownerUserId.value)) else ps.setNull(4, java.sql.Types.OTHER)
                ps.setString(5, lobby.state.name)
                ps.setInt(6, lobby.gridConfig.width)
                ps.setInt(7, lobby.gridConfig.height)
                val title = lobby.title
                if (title != null) ps.setString(8, title.value) else ps.setNull(8, java.sql.Types.VARCHAR)
                val game = lobby.game
                if (game != null) ps.setObject(9, jsonbOf(game)) else ps.setNull(9, java.sql.Types.OTHER)
                ps.setTimestamp(10, Timestamp.from(lobby.lastActivityAt))
                val completedAt = game?.completedAt
                if (completedAt != null) ps.setTimestamp(11, Timestamp.from(completedAt)) else ps.setNull(11, java.sql.Types.TIMESTAMP)
                ps.setString(12, lobby.mode.name)
                ps.executeUpdate()
            }
    }

    private fun rewriteChildren(
        conn: Connection,
        lobby: Lobby,
    ) {
        conn.prepareStatement("DELETE FROM lobby_players WHERE lobby_id = ?").use { ps ->
            ps.setString(1, lobby.id.value)
            ps.executeUpdate()
        }
        if (lobby.players.isNotEmpty()) {
            conn
                .prepareStatement(
                    "INSERT INTO lobby_players (lobby_id, session_id, pseudonym, joined_at, user_id, seat) " +
                        "VALUES (?, ?, ?, ?, ?, ?)",
                ).use { ps ->
                    for (p in lobby.players.values) {
                        ps.setString(1, lobby.id.value)
                        ps.setObject(2, UUID.fromString(p.sessionId.value))
                        ps.setString(3, p.pseudonym.value)
                        ps.setTimestamp(4, Timestamp.from(p.joinedAt))
                        val uid = p.userId
                        if (uid != null) {
                            ps.setObject(5, UUID.fromString(uid.value))
                        } else {
                            ps.setNull(5, java.sql.Types.OTHER)
                        }
                        ps.setInt(6, p.seat)
                        ps.addBatch()
                    }
                    ps.executeBatch()
                }
        }
        conn.prepareStatement("DELETE FROM lobby_cell_entries WHERE lobby_id = ?").use { ps ->
            ps.setString(1, lobby.id.value)
            ps.executeUpdate()
        }
        val entries = lobby.game?.entries
        if (!entries.isNullOrEmpty()) {
            conn
                .prepareStatement(
                    "INSERT INTO lobby_cell_entries " +
                        "(lobby_id, row, col, letter, written_by_session_id, written_at) " +
                        "VALUES (?, ?, ?, ?, ?, ?)",
                ).use { ps ->
                    for ((pos, entry) in entries) {
                        ps.setString(1, lobby.id.value)
                        ps.setInt(2, pos.row)
                        ps.setInt(3, pos.column)
                        ps.setString(4, entry.letter.value.toString())
                        if (entry.sessionId == SessionId.ANON) {
                            ps.setNull(5, java.sql.Types.OTHER)
                        } else {
                            ps.setObject(5, UUID.fromString(entry.sessionId.value))
                        }
                        ps.setTimestamp(6, Timestamp.from(entry.writtenAt))
                        ps.addBatch()
                    }
                    ps.executeBatch()
                }
        }
    }

    private fun deleteLobbyRow(
        conn: Connection,
        id: LobbyId,
    ) {
        conn.prepareStatement("DELETE FROM lobbies WHERE id = ?").use { ps ->
            ps.setString(1, id.value)
            ps.executeUpdate()
        }
    }

    private fun jsonbOf(game: GameSession): PGobject =
        PGobject().apply {
            type = "jsonb"
            value = json.encodeToString(GameSessionPayload.serializer(), GameSessionPayload.from(game))
        }

    private fun decodeGameSession(
        id: LobbyId,
        raw: String,
        entries: Map<Position, CellEntry>,
    ): GameSession = stored(id) { json.decodeFromString(GameSessionPayload.serializer(), raw).toDomain(entries) }
}

/**
 * JSONB-friendly projection of [GameSession] minus `entries`. Entries are stored
 * normalised in `lobby_cell_entries` so resume hydration is a plain join.
 */
@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
@Serializable
private data class GameSessionPayload(
    val puzzle: PuzzlePayload,
    val startedAt: String,
    val completedAt: String? = null,
    val lockedPositions: List<LockedCellPayload> = emptyList(),
    // Never written for a shared game, whose stored payload stays as it was.
    @EncodeDefault(EncodeDefault.Mode.NEVER) val ranksGiven: Int = 0,
) {
    fun toDomain(entries: Map<Position, CellEntry>): GameSession =
        GameSession(
            puzzle = puzzle.toDomain(),
            entries = entries,
            startedAt = Instant.parse(startedAt),
            completedAt = completedAt?.let { Instant.parse(it) },
            lockedPositions = lockedPositions.associate { it.toDomain() },
            ranksGiven = ranksGiven,
        )

    companion object {
        fun from(game: GameSession): GameSessionPayload =
            GameSessionPayload(
                puzzle = PuzzlePayload.from(game.puzzle),
                startedAt = game.startedAt.toString(),
                completedAt = game.completedAt?.toString(),
                lockedPositions =
                    game.lockedPositions.map { (pos, owner) ->
                        LockedCellPayload(pos.row, pos.column, owner.value)
                    },
                ranksGiven = game.ranksGiven,
            )
    }
}

@Serializable
private data class PositionPayload(
    val row: Int,
    val column: Int,
) {
    fun toDomain(): Position = Position(row, column)
}

@Serializable
private data class LockedCellPayload(
    val row: Int,
    val column: Int,
    // legacy payloads pre-ADR-0086 have no owner; absent -> unknown (anon sentinel). A legacy sessionId-keyed value reads forward-compatibly as a PlayerId (ADR-0066 (e)).
    val lockedBy: String? = null,
) {
    fun toDomain(): Pair<Position, PlayerId> = Position(row, column) to (lockedBy?.let { PlayerId(it) } ?: PlayerId.ANON)
}

@Serializable
internal data class PuzzlePayload(
    val id: String,
    val title: String,
    val language: String,
    val width: Int,
    val height: Int,
    val cells: List<CellPayload>,
    val clues: List<CluePayload>,
    val createdAt: String,
) {
    fun toDomain(): GamePuzzle =
        GamePuzzle(
            id = UUID.fromString(id),
            title = title,
            language = language,
            width = width,
            height = height,
            cells = cells.map { it.toDomain() },
            clues = clues.map { it.toDomain() },
            createdAt = Instant.parse(createdAt),
        )

    companion object {
        fun from(puzzle: GamePuzzle): PuzzlePayload =
            PuzzlePayload(
                id = puzzle.id.toString(),
                title = puzzle.title,
                language = puzzle.language,
                width = puzzle.width,
                height = puzzle.height,
                cells = puzzle.cells.map { CellPayload.from(it) },
                clues = puzzle.clues.map { CluePayload.from(it) },
                createdAt = puzzle.createdAt.toString(),
            )
    }
}

@OptIn(kotlinx.serialization.ExperimentalSerializationApi::class)
@Serializable
@JsonClassDiscriminator("kind")
internal sealed class CellPayload {
    abstract fun toDomain(): GameCell

    @Serializable
    @SerialName("letter")
    data class LetterPayload(
        val row: Int,
        val column: Int,
        val answer: String? = null,
    ) : CellPayload() {
        override fun toDomain(): GameCell =
            LetterCell(
                position = Position(row, column),
                answer = answer?.firstOrNull()?.let { Letter(it) },
            )
    }

    @Serializable
    @SerialName("definition")
    data class DefinitionPayload(
        val row: Int,
        val column: Int,
        val clues: List<DefinitionCluePayload>,
    ) : CellPayload() {
        override fun toDomain(): GameCell =
            DefinitionCell(
                position = Position(row, column),
                clues =
                    clues.map {
                        GameDefinitionClue(
                            id = UUID.fromString(it.id),
                            text = it.text,
                            arrow = GameArrow.valueOf(it.arrow),
                            separators = it.separators,
                        )
                    },
            )
    }

    @Serializable
    @SerialName("block")
    data class BlockPayload(
        val row: Int,
        val column: Int,
    ) : CellPayload() {
        override fun toDomain(): GameCell = BlockCell(position = Position(row, column))
    }

    companion object {
        fun from(cell: GameCell): CellPayload =
            when (cell) {
                is LetterCell ->
                    LetterPayload(
                        row = cell.position.row,
                        column = cell.position.column,
                        answer = cell.answer?.value?.toString(),
                    )
                is DefinitionCell ->
                    DefinitionPayload(
                        row = cell.position.row,
                        column = cell.position.column,
                        clues =
                            cell.clues.map {
                                DefinitionCluePayload(
                                    id = it.id.toString(),
                                    text = it.text,
                                    arrow = it.arrow.name,
                                    separators = it.separators,
                                )
                            },
                    )
                is BlockCell ->
                    BlockPayload(
                        row = cell.position.row,
                        column = cell.position.column,
                    )
            }
    }
}

@Serializable
internal data class DefinitionCluePayload(
    val id: String,
    val text: String,
    val arrow: String,
    // Payloads stored before ADR-0096 reached shared games have none.
    val separators: List<Int> = emptyList(),
)

@Serializable
internal data class CluePayload(
    val id: String,
    val direction: String,
    val startRow: Int,
    val startColumn: Int,
    val length: Int,
    val text: String,
) {
    fun toDomain(): GameClue =
        GameClue(
            id = UUID.fromString(id),
            direction = GameClueDirection.valueOf(direction),
            start = Position(startRow, startColumn),
            length = length,
            text = text,
        )

    companion object {
        fun from(clue: GameClue): CluePayload =
            CluePayload(
                id = clue.id.toString(),
                direction = clue.direction.name,
                startRow = clue.start.row,
                startColumn = clue.start.column,
                length = clue.length,
                text = clue.text,
            )
    }
}
