package com.bliss.grid.domain.generation

import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.LetterCell
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row

private const val MAX_TRAPPED_LETTERS = 5

/** Black/white shape of a grid, without letters: `#` is a clue cell, `.` a letter cell. */
data class GridLayout(
    val rows: List<String>,
) {
    val height: Int = rows.size
    val width: Int = rows.firstOrNull()?.length ?: 0

    init {
        require(width >= 2 && height >= 2) { "layout must be at least 2x2, was ${width}x$height" }
        require(rows.all { row -> row.length == width && row.all { it == BLACK || it == WHITE } }) {
            "layout rows must share one width and hold only '$BLACK' and '$WHITE'"
        }
    }

    /** Letters between two clue cells, which one word alone gives away; the top row and left column alternate by design (ADR-0137). */
    val trappedLetters: Int by lazy {
        (1 until height).sumOf { r ->
            (1 until width).count { c ->
                rows[r][c] == WHITE &&
                    (
                        (c < width - 1 && rows[r][c - 1] == BLACK && rows[r][c + 1] == BLACK) ||
                            (r < height - 1 && rows[r - 1][c] == BLACK && rows[r + 1][c] == BLACK)
                    )
            }
        }
    }

    internal fun toCells(): CellArray =
        CellArray(width, height).also { cells ->
            rows.forEachIndexed { r, row -> row.forEachIndexed { c, char -> if (char == BLACK) cells.set(r, c, CellArray.BLACK) } }
        }

    companion object {
        const val BLACK: Char = '#'
        const val WHITE: Char = '.'

        /** The shape of a finished grid. */
        fun of(grid: Grid): GridLayout =
            GridLayout(
                (0 until grid.height).map { r ->
                    (0 until grid.width).joinToString("") { c ->
                        if (grid.cells[Position(Row(r), Column(c))] is LetterCell) "$WHITE" else "$BLACK"
                    }
                },
            )

        internal fun of(cells: CellArray): GridLayout =
            GridLayout(
                (0 until cells.height).map { r ->
                    (0 until cells.width).joinToString("") { c -> if (cells.isBlack(r, c)) "$BLACK" else "$WHITE" }
                },
            )
    }
}

/** What a daily draws from: shapes not in [recent] with few trapped letters, else any shape not in [recent], else every layout (ADR-0137). */
fun List<GridLayout>.forDaily(recent: Set<GridLayout>): List<GridLayout> {
    val unseen = filter { it !in recent }
    return unseen.filter { it.trappedLetters <= MAX_TRAPPED_LETTERS }.ifEmpty { unseen }.ifEmpty { this }
}

/** Port: layouts mined offline (ADR-0117), empty when none are stored for that size. */
fun interface LayoutLibrary {
    fun layouts(
        width: Int,
        height: Int,
    ): List<GridLayout>

    companion object {
        val Empty: LayoutLibrary = LayoutLibrary { _, _ -> emptyList() }
    }
}
