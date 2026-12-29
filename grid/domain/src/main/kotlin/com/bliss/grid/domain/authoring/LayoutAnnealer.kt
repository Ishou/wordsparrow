package com.bliss.grid.domain.authoring

import kotlin.math.exp
import kotlin.random.Random

/** Simulated annealing over the clue cells of a board; now and then an author's word is moved too. */
internal class LayoutAnnealer(
    private val board: AuthorBoard,
    private val cost: LayoutCost,
    private val random: Random,
    private val outOfTime: () -> Boolean,
) {
    /** Leaves the board on the best layout met; true when it breaks no rule. */
    fun improve(
        moves: Int,
        temperature: Double,
        blackShare: Double,
    ): Boolean {
        var current = cost.evaluate(blackShare)
        var best = current
        var bestBoard = board.save()
        for (move in 0 until moves) {
            if (move % MOVES_BETWEEN_CLOCK_READS == 0 && outOfTime()) break
            val heat = temperature * exp(-COOLING * move / moves)
            val undo = if (random.nextInt(MOVES_PER_RELOCATION) == 0) relocate() else flip()
            val next = if (undo.legal) cost.evaluate(blackShare) else Double.POSITIVE_INFINITY
            if (next <= current || random.nextDouble() < exp((current - next) / heat)) {
                current = next
                if (next < best) {
                    best = next
                    bestBoard = board.save()
                }
            } else {
                undo.run()
            }
        }
        board.restore(bestBoard)
        cost.evaluate(blackShare)
        return cost.broken == 0
    }

    private class Undo(
        val legal: Boolean = true,
        val run: () -> Unit,
    )

    private fun relocate(): Undo {
        val before = board.save()
        return Undo(legal = board.relocate(before.spots.random(random))) { board.restore(before) }
    }

    /** Turns a free cell black or white, or slides a clue cell to the next one. */
    private fun flip(): Undo {
        val free = board.freeCells
        if (free.isEmpty()) return Undo(legal = false) {}
        val cell = free[random.nextInt(free.size)]
        val target = if (board.black[cell] && random.nextInt(SLIDE_ODDS) > 0) cell + stepAside() else cell
        val slides = target != cell && target in free && !board.black[target]
        board.black[cell] = !board.black[cell]
        if (slides) board.black[target] = true
        return Undo {
            board.black[cell] = !board.black[cell]
            if (slides) board.black[target] = false
        }
    }

    private fun stepAside(): Int = intArrayOf(1, -1, board.width, -board.width)[random.nextInt(4)]

    private companion object {
        const val COOLING = 3.5
        const val MOVES_PER_RELOCATION = 30
        const val SLIDE_ODDS = 3
        const val MOVES_BETWEEN_CLOCK_READS = 256
    }
}
