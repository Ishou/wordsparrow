package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.AuthoredPuzzleSummary
import com.bliss.grid.application.puzzle.KEPT_AFTER_REMOVAL
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.RemovedPuzzle
import com.bliss.grid.application.puzzle.RemovedPuzzleSummary
import com.bliss.grid.domain.authoring.AuthoredGridName
import kotlinx.serialization.Serializable
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.json.Json
import java.sql.Connection
import java.sql.PreparedStatement
import java.sql.ResultSet
import java.sql.SQLException
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

/** Postgres-backed [AuthoredPuzzleRepository]; erasing or removing nulls the text columns and keeps the row as a tombstone. */
class PostgresAuthoredPuzzleRepository(
    private val dataSource: DataSource,
) : AuthoredPuzzleRepository {
    override fun create(
        conn: Connection,
        puzzle: AuthoredPuzzle,
    ) {
        conn.prepareStatement(INSERT_SQL).use { stmt ->
            stmt.setObject(1, puzzle.puzzleId)
            stmt.setObject(2, puzzle.ownerId)
            stmt.setString(3, puzzle.authorName)
            stmt.setString(4, Json.encodeToString(ENTRIES, puzzle.entries.map { SerializedEntry(it.word, it.clue) }))
            stmt.setString(5, PAYLOAD_JSON.encodeToString(PuzzlePayload.serializer(), PuzzlePayload.fromGrid(puzzle.grid)))
            stmt.setInt(6, puzzle.grid.width)
            stmt.setInt(7, puzzle.grid.height)
            stmt.setInt(8, puzzle.stored.totalLetterCells)
            stmt.setTimestamp(9, Timestamp.from(puzzle.createdAt))
            stmt.executeUpdate()
        }
    }

    override fun find(puzzleId: UUID): AuthoredPuzzleState? =
        query(FIND_SQL, { it.setObject(1, puzzleId) }) { rs -> rs.toState() }.firstOrNull()

    override fun listByOwner(
        ownerId: UUID,
        limit: Int,
        after: PagePosition?,
    ): List<AuthoredPuzzleSummary> =
        query(
            LIST_SQL,
            {
                it.setObject(1, ownerId)
                it.setTimestamp(2, after?.let { position -> Timestamp.from(position.at) })
                it.setTimestamp(3, after?.let { position -> Timestamp.from(position.at) })
                it.setObject(4, after?.id)
                it.setInt(5, limit)
            },
        ) { rs ->
            AuthoredPuzzleSummary(
                puzzleId = rs.getObject("puzzle_id", UUID::class.java),
                width = rs.getInt("width"),
                height = rs.getInt("height"),
                totalLetterCells = rs.getInt("total_letter_cells"),
                entries = rs.entries(),
                createdAt = rs.getTimestamp("created_at").toInstant(),
                name = rs.getString("name"),
            )
        }

    override fun countCreatedSince(
        conn: Connection,
        ownerId: UUID,
        since: Instant,
    ): Int =
        conn.prepareStatement(COUNT_SQL).use { stmt ->
            stmt.setObject(1, ownerId)
            stmt.setTimestamp(2, Timestamp.from(since))
            stmt.executeQuery().use { rs ->
                rs.next()
                rs.getInt(1)
            }
        }

    override fun rename(
        puzzleId: UUID,
        ownerId: UUID,
        name: AuthoredGridName?,
    ): Boolean =
        update(RENAME_SQL) {
            it.setString(1, name?.value)
            it.setObject(2, puzzleId)
            it.setObject(3, ownerId)
        } > 0

    override fun erase(
        puzzleId: UUID,
        now: Instant,
        ownerId: UUID,
    ): Boolean = onLockedGrid(puzzleId) { conn, grid -> grid.ownerId == ownerId && conn.eraseText(grid, now) }

    override fun eraseAny(
        puzzleId: UUID,
        now: Instant,
    ): Boolean = onLockedGrid(puzzleId) { conn, grid -> conn.eraseText(grid, now) }

    override fun remove(
        puzzleId: UUID,
        now: Instant,
    ): Boolean =
        onLockedGrid(puzzleId) { conn, grid ->
            if (grid.live) {
                conn.update(KEEP_SQL, Timestamp.from(now), puzzleId)
                conn.eraseLive(puzzleId, now)
            }
            grid.live
        } ||
            findRemoved(puzzleId, now) != null

    override fun restore(
        puzzleId: UUID,
        now: Instant,
    ): Boolean = onLockedGrid(puzzleId) { conn, grid -> grid.live || conn.update(RESTORE_SQL, puzzleId, keptSince(now)) > 0 }

    override fun findRemoved(
        puzzleId: UUID,
        now: Instant,
    ): RemovedPuzzle? =
        query(
            FIND_REMOVED_SQL,
            {
                it.setObject(1, puzzleId)
                it.setTimestamp(2, keptSince(now))
            },
        ) { rs -> RemovedPuzzle(rs.toPuzzle(rs.getString("payload")), rs.getTimestamp("removed_at").toInstant()) }.firstOrNull()

    override fun listRemoved(
        now: Instant,
        limit: Int,
        after: PagePosition?,
    ): List<RemovedPuzzleSummary> =
        query(
            LIST_REMOVED_SQL,
            {
                it.setTimestamp(1, keptSince(now))
                it.setTimestamp(2, after?.let { position -> Timestamp.from(position.at) })
                it.setTimestamp(3, after?.let { position -> Timestamp.from(position.at) })
                it.setObject(4, after?.id)
                it.setInt(5, limit)
            },
        ) { rs ->
            RemovedPuzzleSummary(
                puzzleId = rs.getObject("puzzle_id", UUID::class.java),
                authorName = rs.getString("author_name"),
                createdAt = rs.getTimestamp("created_at").toInstant(),
                removedAt = rs.getTimestamp("removed_at").toInstant(),
                name = rs.getString("name"),
            )
        }

    override fun deleteByOwner(ownerId: UUID): Int = update(DELETE_SQL) { it.setObject(1, ownerId) }

    private class LockedGrid(
        val puzzleId: UUID,
        val ownerId: UUID,
        val live: Boolean,
    )

    /** Every change to where a text lies takes the grid's row first, so that two of them never cross; false when there is no such grid. */
    private fun onLockedGrid(
        puzzleId: UUID,
        change: (Connection, LockedGrid) -> Boolean,
    ): Boolean =
        dataSource.connection.use { conn ->
            conn.autoCommit = false
            try {
                val changed = conn.lock(puzzleId)?.let { change(conn, it) } ?: false
                conn.commit()
                changed
            } catch (e: SQLException) {
                conn.rollback()
                throw e
            } finally {
                conn.autoCommit = true
            }
        }

    private fun Connection.lock(puzzleId: UUID): LockedGrid? =
        prepareStatement(LOCK_SQL).use { stmt ->
            stmt.setObject(1, puzzleId)
            stmt.executeQuery().use { rs ->
                if (rs.next()) LockedGrid(puzzleId, rs.getObject("owner_id", UUID::class.java), rs.getBoolean("live")) else null
            }
        }

    private fun Connection.eraseText(
        grid: LockedGrid,
        now: Instant,
    ): Boolean {
        if (grid.live) eraseLive(grid.puzzleId, now)
        return update(DELETE_REMOVED_SQL, grid.puzzleId) > 0 || grid.live
    }

    // A report holds the grid's row while it is written, so none can be missed here.
    private fun Connection.eraseLive(
        puzzleId: UUID,
        now: Instant,
    ) {
        update(ERASE_SQL, Timestamp.from(now), puzzleId)
        update(DELETE_REPORTS_SQL, puzzleId)
    }

    private fun Connection.update(
        sql: String,
        vararg values: Any,
    ): Int =
        prepareStatement(sql).use { stmt ->
            values.forEachIndexed { index, value -> stmt.setObject(index + 1, value) }
            stmt.executeUpdate()
        }

    private fun <T> query(
        sql: String,
        bind: (PreparedStatement) -> Unit,
        read: (ResultSet) -> T,
    ): List<T> =
        dataSource.connection.use { conn ->
            conn.prepareStatement(sql).use { stmt ->
                bind(stmt)
                stmt.executeQuery().use { rs -> buildList { while (rs.next()) add(read(rs)) } }
            }
        }

    private fun update(
        sql: String,
        bind: (PreparedStatement) -> Unit,
    ): Int =
        dataSource.connection.use { conn ->
            conn.prepareStatement(sql).use { stmt ->
                bind(stmt)
                stmt.executeUpdate()
            }
        }

    private fun ResultSet.toState(): AuthoredPuzzleState {
        val payload = getString("payload") ?: return AuthoredPuzzleState.Erased
        return AuthoredPuzzleState.Live(toPuzzle(payload))
    }

    private fun ResultSet.toPuzzle(payload: String) =
        AuthoredPuzzle(
            puzzleId = getObject("puzzle_id", UUID::class.java),
            ownerId = getObject("owner_id", UUID::class.java),
            authorName = getString("author_name"),
            entries = entries(),
            grid = stored { PAYLOAD_JSON.decodeFromString(PuzzlePayload.serializer(), payload).toGrid() },
            createdAt = getTimestamp("created_at").toInstant(),
            name = getString("name"),
        )

    private fun ResultSet.entries(): List<AuthoredEntry> =
        stored { Json.decodeFromString(ENTRIES, getString("entries")) }.map { AuthoredEntry(it.word, it.clue) }

    /** The errors of the decoder and of the domain quote what they read, and an author's words never reach a log (ADR-0132 §5). */
    private inline fun <T> stored(decode: () -> T): T =
        try {
            decode()
        } catch (_: IllegalArgumentException) {
            error("a stored authored puzzle is unreadable")
        }

    @Serializable
    private data class SerializedEntry(
        val word: String,
        val clue: String,
    )

    private fun keptSince(now: Instant): Timestamp = Timestamp.from(now - KEPT_AFTER_REMOVAL)

    private companion object {
        val ENTRIES = ListSerializer(SerializedEntry.serializer())
        val PAYLOAD_JSON = Json { encodeDefaults = true }

        const val INSERT_SQL =
            "INSERT INTO authored_puzzles " +
                "(puzzle_id, owner_id, author_name, entries, payload, width, height, total_letter_cells, created_at) " +
                "VALUES (?, ?, ?, ?::jsonb, ?::jsonb, ?, ?, ?, ?)"

        const val FIND_SQL =
            "SELECT puzzle_id, owner_id, author_name, entries, payload, created_at, name FROM authored_puzzles WHERE puzzle_id = ?"

        const val LIST_SQL =
            "SELECT puzzle_id, width, height, total_letter_cells, entries, created_at, name FROM authored_puzzles " +
                "WHERE owner_id = ? AND erased_at IS NULL " +
                "AND (?::timestamptz IS NULL OR (created_at, puzzle_id) < (?, ?::uuid)) " +
                "ORDER BY created_at DESC, puzzle_id DESC LIMIT ?"

        const val COUNT_SQL = "SELECT count(*) FROM authored_puzzles WHERE owner_id = ? AND created_at >= ?"

        const val RENAME_SQL = "UPDATE authored_puzzles SET name = ? WHERE puzzle_id = ? AND owner_id = ? AND erased_at IS NULL"

        const val LOCK_SQL = "SELECT owner_id, erased_at IS NULL AS live FROM authored_puzzles WHERE puzzle_id = ? FOR UPDATE"

        const val ERASE_SQL =
            "UPDATE authored_puzzles SET author_name = NULL, name = NULL, entries = NULL, payload = NULL, erased_at = ? WHERE puzzle_id = ?"

        const val KEEP_SQL =
            "INSERT INTO removed_authored_puzzles (puzzle_id, author_name, name, entries, payload, removed_at) " +
                "SELECT puzzle_id, author_name, name, entries, payload, ? FROM authored_puzzles WHERE puzzle_id = ?"

        const val RESTORE_SQL =
            "WITH kept AS (DELETE FROM removed_authored_puzzles WHERE puzzle_id = ? AND removed_at > ? RETURNING *) " +
                "UPDATE authored_puzzles p SET author_name = kept.author_name, name = kept.name, entries = kept.entries, " +
                "payload = kept.payload, erased_at = NULL FROM kept WHERE p.puzzle_id = kept.puzzle_id"

        const val FIND_REMOVED_SQL =
            "SELECT p.puzzle_id, p.owner_id, r.author_name, r.name, r.entries, r.payload, p.created_at, r.removed_at " +
                "FROM removed_authored_puzzles r JOIN authored_puzzles p USING (puzzle_id) WHERE p.puzzle_id = ? AND r.removed_at > ?"

        const val LIST_REMOVED_SQL =
            "SELECT p.puzzle_id, r.author_name, r.name, p.created_at, r.removed_at " +
                "FROM removed_authored_puzzles r JOIN authored_puzzles p USING (puzzle_id) WHERE r.removed_at > ? " +
                "AND (?::timestamptz IS NULL OR (r.removed_at, r.puzzle_id) < (?, ?::uuid)) " +
                "ORDER BY r.removed_at DESC, r.puzzle_id DESC LIMIT ?"

        const val DELETE_REMOVED_SQL = "DELETE FROM removed_authored_puzzles WHERE puzzle_id = ?"

        const val DELETE_REPORTS_SQL = "DELETE FROM authored_puzzle_reports WHERE puzzle_id = ?"

        const val DELETE_SQL = "DELETE FROM authored_puzzles WHERE owner_id = ?"
    }
}
