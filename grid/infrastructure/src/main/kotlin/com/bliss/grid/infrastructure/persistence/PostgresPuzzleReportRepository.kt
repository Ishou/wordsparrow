package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.PuzzleReportReason
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.application.puzzle.ReportedPuzzle
import java.sql.PreparedStatement
import java.sql.ResultSet
import java.sql.Timestamp
import java.time.Instant
import java.util.UUID
import javax.sql.DataSource

class PostgresPuzzleReportRepository(
    private val dataSource: DataSource,
) : PuzzleReportRepository {
    override fun report(
        puzzleId: UUID,
        reason: PuzzleReportReason,
        now: Instant,
    ): Boolean =
        statement(REPORT_SQL) {
            it.setString(1, reason.name.lowercase())
            it.setTimestamp(2, Timestamp.from(now))
            it.setObject(3, puzzleId)
            it.executeUpdate() > 0
        }

    override fun listOpen(
        limit: Int,
        after: PagePosition?,
    ): List<ReportedPuzzle> =
        statement(LIST_SQL) {
            it.setTimestamp(1, after?.let { position -> Timestamp.from(position.at) })
            it.setTimestamp(2, after?.let { position -> Timestamp.from(position.at) })
            it.setObject(3, after?.id)
            it.setInt(4, limit)
            it.executeQuery().use { rs -> buildList { while (rs.next()) add(rs.toReported()) } }
        }

    override fun dismiss(puzzleId: UUID) {
        statement("DELETE FROM authored_puzzle_reports WHERE puzzle_id = ?") {
            it.setObject(1, puzzleId)
            it.executeUpdate()
        }
    }

    private fun <T> statement(
        sql: String,
        run: (PreparedStatement) -> T,
    ): T = dataSource.connection.use { conn -> conn.prepareStatement(sql).use(run) }

    private fun ResultSet.toReported(): ReportedPuzzle {
        val reasons = (getArray("reasons").array as Array<*>).map { PuzzleReportReason.valueOf((it as String).uppercase()) }
        val counts = (getArray("counts").array as Array<*>).map { it as Int }
        return ReportedPuzzle(
            puzzleId = getObject("puzzle_id", UUID::class.java),
            authorName = getString("author_name"),
            createdAt = getTimestamp("created_at").toInstant(),
            lastReportedAt = getTimestamp("last_reported_at").toInstant(),
            counts = reasons.zip(counts).toMap(),
            name = getString("name"),
        )
    }

    private companion object {
        // The row lock keeps the grid from being erased or deleted between the read and the insert.
        const val REPORT_SQL =
            "INSERT INTO authored_puzzle_reports (puzzle_id, reason, report_count, last_reported_at) " +
                "SELECT puzzle_id, ?, 1, ? FROM authored_puzzles WHERE puzzle_id = ? AND erased_at IS NULL FOR SHARE " +
                "ON CONFLICT (puzzle_id, reason) DO UPDATE SET " +
                "report_count = authored_puzzle_reports.report_count + 1, " +
                "last_reported_at = GREATEST(authored_puzzle_reports.last_reported_at, EXCLUDED.last_reported_at)"

        const val LIST_SQL =
            "SELECT * FROM (" +
                "SELECT p.puzzle_id, p.author_name, p.name, p.created_at, max(r.last_reported_at) AS last_reported_at, " +
                "array_agg(r.reason ORDER BY r.reason) AS reasons, array_agg(r.report_count ORDER BY r.reason) AS counts " +
                "FROM authored_puzzle_reports r JOIN authored_puzzles p USING (puzzle_id) " +
                "WHERE p.erased_at IS NULL GROUP BY p.puzzle_id) reported " +
                "WHERE (?::timestamptz IS NULL OR (last_reported_at, puzzle_id) < (?, ?::uuid)) " +
                "ORDER BY last_reported_at DESC, puzzle_id DESC LIMIT ?"
    }
}
