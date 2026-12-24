package com.bliss.grid.domain.generation

private const val INTERIOR_PAIR_WEIGHT = 5

// Above any interior pair: one removal dissolves a zigzag, and printed grids have almost none (ADR-0117).
private const val ZIGZAG_WEIGHT = 10

/** Backoff distillation (ADR-0117): whitens blacks while a removal keeps the board structurally valid and fillable. */
internal object BackoffDistiller {
    private val SIDES = intArrayOf(-1, 1)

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
                // Each removal eats fill slack, so clustered blacks go first; re-ranked because a removal can dissolve a cluster.
                val (r, c) = untried.maxBy { (r, c) -> clusterScore(cells, r, c) }.also(untried::remove)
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

    private fun clusterScore(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Int = pairScore(cells, r, c) + ZIGZAG_WEIGHT * zigzagsThrough(cells, r, c)

    /** Zigzags (`<` or `V` shapes) holding this black: three blacks touching at the corners, where the chain turns back. */
    internal fun zigzagsThrough(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Int {
        val asEnd =
            SIDES.sumOf { v ->
                SIDES.sumOf { h ->
                    if (isLoose(cells, r + v, c + h)) {
                        listOf(r + 2 * v to c, r to c + 2 * h).count { (er, ec) -> isLoose(cells, er, ec) }
                    } else {
                        0
                    }
                }
            }
        return turnsAt(cells, r, c) + asEnd
    }

    private fun turnsAt(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Int =
        SIDES.count { s -> isLoose(cells, r - 1, c + s) && isLoose(cells, r + 1, c + s) } +
            SIDES.count { s -> isLoose(cells, r + s, c - 1) && isLoose(cells, r + s, c + 1) }

    /** A black outside the boundary skeleton. */
    private fun isLoose(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r in 1 until cells.height && c in 1 until cells.width && cells.isBlack(r, c)

    /** Each zigzag counts once, by the black where it turns back. */
    internal fun countZigzags(cells: CellArray): Int = removableBlacks(cells).sumOf { (r, c) -> turnsAt(cells, r, c) }

    private fun isInterior(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r in 1 until cells.height - 1 && c in 1 until cells.width - 1
}
