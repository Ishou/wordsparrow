package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.BlackCellLayout
import com.bliss.grid.domain.generation.CellArray
import com.bliss.grid.domain.validation.GridValidator
import kotlin.math.abs
import kotlin.math.log10

/** Scores the clue cells of a board, lower being better: broken rules first, then how hard the lexicon finds it to fill. */
internal class LayoutCost(
    private val board: AuthorBoard,
    private val candidates: PatternCandidates,
) {
    private val size = board.size
    private val width = board.width
    private val black = board.black
    private val cluesHeld = IntArray(size)
    private val holdsLongClue = BooleanArray(size)
    private val inWord = BooleanArray(size)
    private val slack = DoubleArray(size)
    private val acrossRun = IntArray(size)
    private val downRun = IntArray(size)
    private val acrossShares = arrayOfNulls<FloatArray>(size)
    private val downShares = arrayOfNulls<FloatArray>(size)
    private var runs = 0
    private var cost = 0.0

    /** Rules broken by the board as last evaluated; it cannot be filled until there are none. */
    var broken: Int = 0
        private set

    /** Clues too long to share their cell that do share it, as last evaluated. */
    var sharedLongClues: Int = 0
        private set

    fun evaluate(blackShare: Double): Double {
        reset()
        for (row in 0 until board.height) line(row * width, 1, width, across = true)
        for (column in 0 until width) line(column, width, board.height, across = false)
        cost += abs(black.count { it } - blackShare * size)
        for (cell in 0 until size) if (black[cell]) scoreClueCell(cell) else scoreLetterCell(cell)
        for (run in 0 until runs) {
            cost -= SOLUTIONS_WEIGHT * slack[run]
            if (slack[run] < 0) cost += TIGHT_RUN_COST * slack[run] * slack[run]
        }
        cost += sharedLongClues * SHARED_LONG_CLUE_COST
        val cells = board.toCells()
        broken += clamps(cells)
        if (BlackCellLayout.disconnectsWhite(cells)) broken++
        return cost + BROKEN_COST * broken
    }

    private fun reset() {
        cluesHeld.fill(0)
        holdsLongClue.fill(false)
        inWord.fill(false)
        acrossShares.fill(null)
        downShares.fill(null)
        runs = 0
        cost = 0.0
        broken = 0
        sharedLongClues = 0
    }

    private fun line(
        first: Int,
        step: Int,
        length: Int,
        across: Boolean,
    ) {
        var start = 0
        while (start < length) {
            val isBlack = black[first + start * step]
            var end = start
            while (end < length && black[first + end * step] == isBlack) end++
            if (isBlack) {
                if (end - start > 2) broken += end - start - 2
                if (end - start == 2) cost += TOUCHING_BLACKS_COST
            } else if (end - start > 1) {
                run(first + start * step, step, end - start, across, atEdge = start == 0, walled = end < length)
            }
            start = end
        }
    }

    private fun run(
        head: Int,
        step: Int,
        length: Int,
        across: Boolean,
        atEdge: Boolean,
        walled: Boolean,
    ) {
        for (k in 0 until length) inWord[head + k * step] = true
        val authorWord = (if (across) board.acrossWord else board.downWord)[head]
        // At the edge, the clue sits on the frame, on the other axis.
        val clueCell = if (atEdge) head - (if (across) width else 1) else head - step
        if (clueCell < 0 || !black[clueCell]) {
            broken++
        } else {
            cluesHeld[clueCell]++
            if (authorWord != null && authorWord.entry.clue.length > LONG_CLUE) holdsLongClue[clueCell] = true
        }
        val tip = head + (length - 1) * step
        if (walled && length < GridValidator.DEAD_END_MIN_LEN && isWalledIn(tip, across)) broken++
        if (length == 2) cost += TWO_LETTER_COST
        if (length == 3) cost += THREE_LETTER_COST
        if (authorWord == null) scoreFill(head, step, length, across)
    }

    private fun isWalledIn(
        tip: Int,
        across: Boolean,
    ): Boolean =
        if (across) {
            (tip < width || black[tip - width]) && (tip + width >= size || black[tip + width])
        } else {
            (tip % width == 0 || black[tip - 1]) && (tip % width == width - 1 || black[tip + 1])
        }

    private fun scoreFill(
        head: Int,
        step: Int,
        length: Int,
        across: Boolean,
    ) {
        val pattern = String(CharArray(length) { board.letters[head + it * step] })
        val found = candidates.of(pattern)
        if (found == null) {
            broken++
            return
        }
        slack[runs] = found.logCount
        for (k in 0 until length) {
            (if (across) acrossRun else downRun)[head + k * step] = runs
            (if (across) acrossShares else downShares)[head + k * step] = found.shares[k]
        }
        runs++
    }

    private fun scoreClueCell(cell: Int) {
        if (cluesHeld[cell] == 0) broken++
        if (cluesHeld[cell] > 1 && holdsLongClue[cell]) sharedLongClues++
    }

    private fun scoreLetterCell(cell: Int) {
        if (!inWord[cell]) broken++
        if (board.acrossWord[cell]?.known == false && board.downWord[cell]?.known == false) cost += UNKNOWN_CROSSING_COST
        val across = acrossShares[cell] ?: return
        val down = downShares[cell] ?: return
        if (board.letters[cell] != AuthorBoard.NO_LETTER) return
        var agreeing = 0f
        for (letter in across.indices) agreeing += across[letter] * down[letter]
        if (agreeing <= 0f) {
            broken++
            return
        }
        val half = log10(agreeing.toDouble()) / 2
        slack[acrossRun[cell]] += half
        slack[downRun[cell]] += half
    }

    private fun clamps(cells: CellArray): Int =
        (0 until size).count {
            black[it] && BlackCellLayout.isVerticalClamp(cells, it / width, it % width)
        } + (0 until size).count { black[it] && BlackCellLayout.isHorizontalClamp(cells, it / width, it % width) }

    companion object {
        /** Beyond this, a clue sharing its cell is written very small. */
        const val LONG_CLUE: Int = 20
        private const val BROKEN_COST = 15.0
        private const val TOUCHING_BLACKS_COST = 3.0
        private const val TWO_LETTER_COST = 1.2
        private const val THREE_LETTER_COST = 0.4
        private const val SOLUTIONS_WEIGHT = 0.7
        private const val TIGHT_RUN_COST = 1.5
        private const val SHARED_LONG_CLUE_COST = 2.5
        private const val UNKNOWN_CROSSING_COST = 6.0
    }
}
