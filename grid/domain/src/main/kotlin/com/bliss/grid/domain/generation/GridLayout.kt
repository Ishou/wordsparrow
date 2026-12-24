package com.bliss.grid.domain.generation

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

    internal fun toCells(): CellArray =
        CellArray(width, height).also { cells ->
            rows.forEachIndexed { r, row -> row.forEachIndexed { c, char -> if (char == BLACK) cells.set(r, c, CellArray.BLACK) } }
        }

    companion object {
        const val BLACK: Char = '#'
        const val WHITE: Char = '.'

        internal fun of(cells: CellArray): GridLayout =
            GridLayout(
                (0 until cells.height).map { r ->
                    (0 until cells.width).joinToString("") { c -> if (cells.isBlack(r, c)) "$BLACK" else "$WHITE" }
                },
            )
    }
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
