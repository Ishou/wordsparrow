package com.bliss.game.infrastructure.persistence

import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceFinish
import com.bliss.game.domain.RaceGrid
import com.bliss.game.domain.RaceLetter
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.sql.Connection
import java.sql.ResultSet
import java.sql.Timestamp
import java.sql.Types
import java.time.Instant
import java.util.UUID

/** The rows of `race_grids`; every call runs on the connection that holds the lock of the lobby. */
internal class PostgresRaceGrids(
    private val json: Json,
) {
    fun load(
        conn: Connection,
        lobby: Lobby,
    ): Race {
        val grids = LinkedHashMap<PlayerId, RaceGrid>()
        conn.prepareStatement("SELECT * FROM race_grids WHERE lobby_id = ? AND puzzle_id = ?").use { ps ->
            ps.setString(1, lobby.id.value)
            ps.setObject(2, lobby.game?.puzzle?.id, Types.OTHER)
            ps.executeQuery().use { rs ->
                while (rs.next()) stored(lobby.id) { rs.toGrid() }.let { grids[it.player.playerId] = it }
            }
        }
        return Race(lobby, grids)
    }

    /** The grids follow a lobby written as a whole; it only changes mode in the waiting room, where there is none. */
    fun follow(
        conn: Connection,
        before: Lobby,
        next: Lobby,
    ) {
        if (before.mode != LobbyMode.RACE || next.mode != LobbyMode.RACE) return
        load(conn, before).let { replace(conn, it, it.after(next)) }
    }

    /** Leaves exactly the grids of [next]; one that did not change is not written again. */
    fun replace(
        conn: Connection,
        before: Race,
        next: Race,
    ) {
        val puzzleId =
            next.lobby.game
                ?.puzzle
                ?.id
        val sameGame =
            puzzleId ==
                before.lobby.game
                    ?.puzzle
                    ?.id
        val changed = next.grids.filter { (id, grid) -> !sameGame || before.grids[id] != grid }
        val kept = (next.grids - changed.keys).keys.map { UUID.fromString(it.value) }
        conn
            .prepareStatement(
                "DELETE FROM race_grids WHERE lobby_id = ? AND NOT (puzzle_id IS NOT DISTINCT FROM ? AND player_id = ANY(?))",
            ).use { ps ->
                ps.setString(1, next.lobby.id.value)
                ps.setObject(2, puzzleId, Types.OTHER)
                ps.setArray(3, conn.createArrayOf("uuid", kept.toTypedArray()))
                ps.executeUpdate()
            }
        conn
            .prepareStatement(
                "INSERT INTO race_grids " +
                    "(lobby_id, puzzle_id, session_id, user_id, pseudonym, seat, joined_at, letters, rank, finished_at, gave_up) " +
                    "VALUES (?, ?, ?, ?, ?, ?, ?, CAST(? AS jsonb), ?, ?, ?)",
            ).use { ps ->
                for (grid in changed.values) {
                    val player = grid.player
                    ps.setString(1, next.lobby.id.value)
                    ps.setObject(2, puzzleId)
                    ps.setObject(3, UUID.fromString(player.sessionId.value))
                    ps.setObject(4, player.userId?.let { UUID.fromString(it.value) }, Types.OTHER)
                    ps.setString(5, player.pseudonym.value)
                    ps.setInt(6, player.seat)
                    ps.setTimestamp(7, Timestamp.from(player.joinedAt))
                    ps.setString(8, json.encodeToString(grid.letters()))
                    ps.setObject(9, grid.finish?.rank, Types.INTEGER)
                    ps.setTimestamp(10, grid.finish?.let { Timestamp.from(it.at) })
                    ps.setBoolean(11, grid.gaveUp)
                    ps.addBatch()
                }
                ps.executeBatch()
            }
    }

    /** Also for a player who has left, thus found by no seat. */
    fun rename(
        conn: Connection,
        locked: List<String>,
        userId: UserId,
        pseudonym: Pseudonym,
    ): Set<LobbyId> =
        conn
            .prepareStatement(
                "UPDATE race_grids SET pseudonym = ? WHERE user_id = ? AND pseudonym <> ? AND lobby_id = ANY(?) RETURNING lobby_id",
            ).use { ps ->
                ps.setString(1, pseudonym.value)
                ps.setObject(2, UUID.fromString(userId.value))
                ps.setString(3, pseudonym.value)
                ps.setArray(4, conn.createArrayOf("text", locked.toTypedArray()))
                ps.executeQuery().use { rs -> buildSet { while (rs.next()) add(LobbyId(rs.getString(1))) } }
            }

    fun erase(
        conn: Connection,
        held: String,
        sessionId: UUID,
        userId: UUID?,
    ) {
        conn.prepareStatement("DELETE FROM race_grids WHERE $held").use { ps ->
            ps.setObject(1, sessionId)
            ps.setObject(2, userId, Types.OTHER)
            ps.executeUpdate()
        }
    }

    fun forget(
        conn: Connection,
        account: UUID,
    ): Set<LobbyId> =
        conn.prepareStatement("DELETE FROM race_grids WHERE user_id = ? RETURNING lobby_id").use { ps ->
            ps.setObject(1, account)
            ps.executeQuery().use { rs -> buildSet { while (rs.next()) add(LobbyId(rs.getString(1))) } }
        }

    /** Whether the secret of [sessionId] is remembered, without which a guest has no grid (ADR-0133 §7). */
    fun isProved(
        conn: Connection,
        sessionId: SessionId,
    ): Boolean =
        conn.prepareStatement("SELECT 1 FROM session_secrets WHERE session_id = ?").use { ps ->
            ps.setObject(1, UUID.fromString(sessionId.value))
            ps.executeQuery().use { it.next() }
        }

    private fun RaceGrid.letters(): List<RaceLetterPayload> =
        entries.map { (position, entry) ->
            RaceLetterPayload(position.row, position.column, entry.letter.value, entry.writtenAt.toString(), position in locked)
        }

    private fun ResultSet.toGrid(): RaceGrid {
        val letters = json.decodeFromString<List<RaceLetterPayload>>(getString("letters"))
        return RaceGrid(
            player =
                Player(
                    sessionId = SessionId(getString("session_id")),
                    pseudonym = Pseudonym(getString("pseudonym")),
                    joinedAt = getTimestamp("joined_at").toInstant(),
                    userId = getString("user_id")?.let { UserId(it) },
                    seat = getInt("seat"),
                ),
            entries = letters.associate { it.position() to RaceLetter(Letter(it.letter), Instant.parse(it.writtenAt)) },
            locked = letters.filter { it.locked }.map { it.position() }.toSet(),
            finish = getTimestamp("finished_at")?.let { RaceFinish(getInt("rank"), it.toInstant()) },
            gaveUp = getBoolean("gave_up"),
        )
    }
}

/** The errors of the decoder and of the domain quote what they read, and a player's letters never reach a log (ADR-0133). */
internal inline fun <T> stored(
    id: LobbyId,
    read: () -> T,
): T =
    try {
        read()
    } catch (_: IllegalArgumentException) {
        error("the stored game of lobby ${id.value} is unreadable")
    }

@Serializable
private data class RaceLetterPayload(
    val row: Int,
    val column: Int,
    val letter: Char,
    val writtenAt: String,
    val locked: Boolean,
) {
    fun position(): Position = Position(row, column)
}
