package com.bliss.grid.infrastructure.persistence

import com.bliss.grid.application.puzzle.CustomPuzzle
import com.bliss.grid.application.puzzle.CustomPuzzleRepository
import com.bliss.grid.application.puzzle.CustomPuzzleSummary
import com.bliss.grid.application.puzzle.StoredPuzzle
import java.sql.Connection
import java.util.UUID
import javax.sql.DataSource

/** Postgres-backed [CustomPuzzleRepository]; [create] runs on the caller's advisory-lock transaction. */
class PostgresCustomPuzzleRepository(
    private val dataSource: DataSource,
    private val puzzles: PostgresPuzzleRepository,
) : CustomPuzzleRepository {
    override fun create(
        conn: Connection,
        custom: CustomPuzzle,
        stored: StoredPuzzle,
    ) {
        puzzles.insert(conn, custom.puzzleId, stored)
        conn.prepareStatement("INSERT INTO custom_puzzles (puzzle_id, owner_id, confirm_words) VALUES (?, ?, ?)").use { stmt ->
            stmt.setObject(1, custom.puzzleId)
            stmt.setObject(2, custom.ownerId)
            stmt.setBoolean(3, custom.confirmWords)
            stmt.executeUpdate()
        }
    }

    override fun find(puzzleId: UUID): CustomPuzzle? =
        dataSource.connection.use { conn ->
            conn.prepareStatement("SELECT owner_id, confirm_words FROM custom_puzzles WHERE puzzle_id = ?").use { stmt ->
                stmt.setObject(1, puzzleId)
                stmt.executeQuery().use { rs ->
                    if (!rs.next()) {
                        null
                    } else {
                        CustomPuzzle(puzzleId, rs.getObject("owner_id", UUID::class.java), rs.getBoolean("confirm_words"))
                    }
                }
            }
        }

    override fun listByOwner(
        ownerId: UUID,
        limit: Int,
    ): List<CustomPuzzleSummary> =
        dataSource.connection.use { conn ->
            conn.prepareStatement(LIST_SQL).use { stmt ->
                stmt.setObject(1, ownerId)
                stmt.setInt(2, limit)
                stmt.executeQuery().use { rs ->
                    buildList {
                        while (rs.next()) {
                            add(
                                CustomPuzzleSummary(
                                    puzzleId = rs.getObject("puzzle_id", UUID::class.java),
                                    width = rs.getInt("width"),
                                    height = rs.getInt("height"),
                                    confirmWords = rs.getBoolean("confirm_words"),
                                    totalLetterCells = rs.getInt("total_letter_cells"),
                                    createdAt = rs.getTimestamp("created_at").toInstant(),
                                ),
                            )
                        }
                    }
                }
            }
        }

    override fun deleteByOwner(ownerId: UUID): Int =
        dataSource.connection.use { conn ->
            conn.prepareStatement(DELETE_SQL).use { stmt ->
                stmt.setObject(1, ownerId)
                stmt.executeUpdate()
            }
        }

    private companion object {
        const val LIST_SQL =
            "SELECT p.puzzle_id, p.width, p.height, p.total_letter_cells, p.created_at, c.confirm_words " +
                "FROM custom_puzzles c JOIN puzzles p USING (puzzle_id) " +
                "WHERE c.owner_id = ? ORDER BY p.created_at DESC, p.puzzle_id DESC LIMIT ?"

        // The custom_puzzles row follows through ON DELETE CASCADE.
        const val DELETE_SQL =
            "DELETE FROM puzzles WHERE puzzle_id IN (SELECT puzzle_id FROM custom_puzzles WHERE owner_id = ?)"
    }
}
