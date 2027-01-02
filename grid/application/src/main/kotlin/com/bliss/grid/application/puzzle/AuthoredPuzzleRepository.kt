package com.bliss.grid.application.puzzle

import com.bliss.grid.domain.authoring.AuthorEntry
import com.bliss.grid.domain.authoring.AuthoredGridName
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.WordPlacement
import java.sql.Connection
import java.time.Instant
import java.util.UUID

/** Grids made from a player's own words (ADR-0132), kept apart from [PuzzleRepository] so corpus maintenance cannot reach them. */
interface AuthoredPuzzleRepository {
    /** Stores the grid on the caller's transaction. */
    fun create(
        conn: Connection,
        puzzle: AuthoredPuzzle,
    )

    /** `null` when no player ever made a grid with this id. */
    fun find(puzzleId: UUID): AuthoredPuzzleState?

    /** Newest first, without the erased ones; [after] is the last row of the page before. */
    fun listByOwner(
        ownerId: UUID,
        limit: Int,
        after: PagePosition? = null,
    ): List<AuthoredPuzzleSummary>

    /** Erased grids count too, so deleting does not give the quota back. */
    fun countCreatedSince(
        conn: Connection,
        ownerId: UUID,
        since: Instant,
    ): Int

    /** Names, renames or, with `null`, unnames; false when it is not a grid of [ownerId] that still has its text. */
    fun rename(
        puzzleId: UUID,
        ownerId: UUID,
        name: AuthoredGridName?,
    ): Boolean

    /** The author erases: every text of the grid goes, its id and [now], the time of erasure, stay; false when it is not a grid of [ownerId]. */
    fun erase(
        puzzleId: UUID,
        now: Instant,
        ownerId: UUID,
    ): Boolean

    /** The maintainer removes, whoever the owner is; otherwise the same as [erase]. */
    fun remove(
        puzzleId: UUID,
        now: Instant,
    ): Boolean

    /** Account deletion (ADR-0132 §6): nothing is left, not even the ids; returns how many rows went. */
    fun deleteByOwner(ownerId: UUID): Int
}

/** Where a page ended; the id settles rows of the same instant, ordered as Postgres orders them. */
data class PagePosition(
    val at: Instant,
    val id: UUID,
) : Comparable<PagePosition> {
    // UUID.compareTo is signed; the text form sorts like the bytes do.
    override fun compareTo(other: PagePosition): Int = compareValuesBy(this, other, { it.at }, { it.id.toString() })
}

sealed interface AuthoredPuzzleState {
    data class Live(
        val puzzle: AuthoredPuzzle,
    ) : AuthoredPuzzleState

    data object Erased : AuthoredPuzzleState
}

/** A word and its clue as the author typed them. */
data class AuthoredEntry(
    val word: String,
    val clue: String,
)

data class AuthoredPuzzle(
    val puzzleId: UUID,
    val ownerId: UUID,
    val authorName: String,
    val entries: List<AuthoredEntry>,
    val grid: Grid,
    val createdAt: Instant,
    /** Given once the grid is stored, never by [AuthoredPuzzleRepository.create]. */
    val name: String? = null,
) {
    /** What the read, validate and verify paths expect; no hints, because a hint would hand out answers. */
    val stored: StoredPuzzle
        get() = StoredPuzzle(grid, title = "Grille d'auteur", language = "fr", hintsAllowed = 0, createdAt = createdAt)

    /** The author's words in the grid, known by letters and clue: the site may have given the same clue to a word of its own. */
    val authorPlacements: List<WordPlacement>
        get() {
            val own = entries.map { AuthorEntry.lettersOf(it.word) to it.clue }.toSet()
            return grid.placements.filter { (it.word.text to it.chosenClue.text) in own }
        }
}

data class AuthoredPuzzleSummary(
    val puzzleId: UUID,
    val width: Int,
    val height: Int,
    val totalLetterCells: Int,
    val entries: List<AuthoredEntry>,
    val createdAt: Instant,
    val name: String? = null,
)
