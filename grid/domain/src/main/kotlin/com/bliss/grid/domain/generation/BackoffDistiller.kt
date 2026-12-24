package com.bliss.grid.domain.generation

private const val INTERIOR_PAIR_WEIGHT = 5

/** Backoff distillation (ADR-0117): whitens blacks while a removal keeps the board structurally valid and fillable. */
internal object BackoffDistiller {
    fun distill(
        start: CellArray,
        minLen: Int,
        lexicon: Lexicon,
        fills: (CellArray) -> Boolean,
    ): CellArray {
        val cells = start.copy()
        var improved = true
        while (improved) {
            improved = false
            val untried = removableBlacks(cells)
            while (untried.isNotEmpty()) {
                // Each removal eats fill slack, so side-by-side blacks go first; re-ranked because a removal can dissolve a pair.
                val (r, c) = untried.maxBy { (r, c) -> pairScore(cells, r, c) }.also(untried::remove)
                cells.set(r, c, CellArray.EMPTY)
                // Cheap structural gate before the expensive fill check.
                if (SlotRegistry.build(cells, lexicon, minLen) != null && fills(cells)) {
                    improved = true
                } else {
                    cells.set(r, c, CellArray.BLACK)
                }
            }
        }
        return cells
    }

    /** Interior only: the boundary skeleton (row 0 / col 0) launches the edge clues and stays put. */
    private fun removableBlacks(cells: CellArray): MutableList<Pair<Int, Int>> =
        (1 until cells.height)
            .flatMap { r -> (1 until cells.width).map { c -> r to c } }
            .filterTo(mutableListOf()) { (r, c) -> cells.isBlack(r, c) }

    /** Interior pairs outweigh edge pairs: printed grids tolerate only the latter. */
    private fun pairScore(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Int =
        listOf(r - 1 to c, r + 1 to c, r to c - 1, r to c + 1)
            .filter { (nr, nc) -> nr < cells.height && nc < cells.width && cells.isBlack(nr, nc) }
            .sumOf { (nr, nc) -> if (isInterior(cells, r, c) && isInterior(cells, nr, nc)) INTERIOR_PAIR_WEIGHT else 1 }

    private fun isInterior(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r in 1 until cells.height - 1 && c in 1 until cells.width - 1
}
