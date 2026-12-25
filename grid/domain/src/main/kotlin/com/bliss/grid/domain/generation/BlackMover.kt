package com.bliss.grid.domain.generation

import kotlin.random.Random

private const val ZIGZAG_FLAW = 10.0
private const val INTERIOR_PAIR_FLAW = 6.0
private const val EDGE_PAIR_FLAW = 1.5
private const val BLACK_FLAW = 0.5
private const val TWO_LETTER_FLAW = 0.35
private const val THREE_LETTER_FLAW = 0.15

// Without this credit the search buys fewer touches by cutting long words short.
private const val LONG_WORD_CREDIT = 0.6
private const val LONG_WORD_LENGTH = 6

private const val REACH = 3
private const val FILLS_TRIED_PER_BLACK = 3
private const val TOUCHING_BLACK_TICKETS = 6
private const val ORDER_JITTER = 3.0

// A rare small step back lets the search leave a dead end.
private const val STEP_BACK_ODDS = 12
private const val STEP_BACK = 0.8

/** Moves blacks a few cells, or drops them, so that fewer touch (ADR-0117): a move often fills where a plain removal does not. */
internal object BlackMover {
    private class Move(
        val target: Pair<Int, Int>?,
        val flaws: Double,
    )

    /** Every layout accepted while [running], [start] included; each one is structurally valid and passed [fills]. */
    fun improve(
        start: CellArray,
        minLen: Int,
        lexicon: Lexicon,
        random: Random,
        running: () -> Boolean,
        fills: (CellArray) -> Boolean,
    ): List<CellArray> {
        val cells = start.copy()
        val accepted = mutableListOf(start.copy())
        var current = flaws(cells)
        while (running()) {
            val (r, c) = pickBlack(cells, random) ?: break
            cells.set(r, c, CellArray.EMPTY)
            val moves = betterMoves(cells, r, c, current, random) { SlotRegistry.build(it, lexicon, minLen) != null }
            val kept =
                moves.take(FILLS_TRIED_PER_BLACK).firstOrNull { move ->
                    move.target?.let { (tr, tc) -> cells.set(tr, tc, CellArray.BLACK) }
                    fills(cells).also { ok -> if (!ok) move.target?.let { (tr, tc) -> cells.set(tr, tc, CellArray.EMPTY) } }
                }
            if (kept == null) {
                cells.set(r, c, CellArray.BLACK)
            } else {
                current = kept.flaws
                accepted += cells.copy()
            }
        }
        return accepted
    }

    /** Lower is closer to print; row 0 and column 0 are the clue skeleton, so pairs inside it do not count. */
    fun flaws(cells: CellArray): Double {
        val pairs = looseBlacks(cells).flatMap { (r, c) -> pairsFrom(cells, r, c) }
        val interior = pairs.count { it }
        return ZIGZAG_FLAW * BackoffDistiller.countZigzags(cells) +
            INTERIOR_PAIR_FLAW * interior +
            EDGE_PAIR_FLAW * (pairs.size - interior) +
            BLACK_FLAW * cells.countBlack() +
            wordLengths(cells).sumOf(::lengthFlaw)
    }

    private fun lengthFlaw(length: Int): Double =
        when {
            length == 2 -> TWO_LETTER_FLAW
            length == 3 -> THREE_LETTER_FLAW
            length >= LONG_WORD_LENGTH -> -LONG_WORD_CREDIT
            else -> 0.0
        }

    /** One entry per pair, true when both blacks are off the edges; pairs with the skeleton are seen from the loose side only. */
    private fun pairsFrom(
        cells: CellArray,
        r: Int,
        c: Int,
    ): List<Boolean> {
        val ahead = listOf(r + 1 to c, r to c + 1).filter { (nr, nc) -> isBlack(cells, nr, nc) }
        val skeleton = listOf(r - 1 to c, r to c - 1).filter { (nr, nc) -> (nr == 0 || nc == 0) && isBlack(cells, nr, nc) }
        return ahead.map { (nr, nc) -> isInterior(cells, r, c) && isInterior(cells, nr, nc) } + skeleton.map { false }
    }

    private fun pickBlack(
        cells: CellArray,
        random: Random,
    ): Pair<Int, Int>? =
        looseBlacks(cells)
            .flatMap { (r, c) -> List(if (touches(cells, r, c)) TOUCHING_BLACK_TICKETS else 1) { r to c } }
            .randomOrNull(random)

    /** [cells] has the black at ([r], [c]) lifted; candidates come back best first, jittered so repeats try something else. */
    private fun betterMoves(
        cells: CellArray,
        r: Int,
        c: Int,
        current: Double,
        random: Random,
        valid: (CellArray) -> Boolean,
    ): List<Move> {
        val moves = mutableListOf<Move>()
        flaws(cells).let { if (it < current && valid(cells)) moves += Move(null, it) }
        for (tr in maxOf(1, r - REACH)..minOf(cells.height - 1, r + REACH)) {
            for (tc in maxOf(1, c - REACH)..minOf(cells.width - 1, c + REACH)) {
                if ((tr == r && tc == c) || cells.isBlack(tr, tc)) continue
                cells.set(tr, tc, CellArray.BLACK)
                val slack = if (random.nextInt(STEP_BACK_ODDS) == 0) STEP_BACK else 0.0
                flaws(cells).let { if (it < current + slack && valid(cells)) moves += Move(tr to tc, it) }
                cells.set(tr, tc, CellArray.EMPTY)
            }
        }
        return moves.map { it to it.flaws + random.nextDouble() * ORDER_JITTER }.sortedBy { it.second }.map { it.first }
    }

    private fun looseBlacks(cells: CellArray): List<Pair<Int, Int>> =
        (1 until cells.height).flatMap { r -> (1 until cells.width).map { c -> r to c } }.filter { (r, c) -> cells.isBlack(r, c) }

    private fun touches(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = listOf(r - 1 to c, r + 1 to c, r to c - 1, r to c + 1).any { (nr, nc) -> isBlack(cells, nr, nc) }

    private fun wordLengths(cells: CellArray): List<Int> {
        val rows = (0 until cells.height).map { r -> (0 until cells.width).map { c -> cells.isBlack(r, c) } }
        val columns = (0 until cells.width).map { c -> (0 until cells.height).map { r -> cells.isBlack(r, c) } }
        return (rows + columns).flatMap { line ->
            line.joinToString("") { if (it) "#" else "." }.split('#').map(String::length)
        }
    }

    private fun isBlack(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r < cells.height && c < cells.width && cells.isBlack(r, c)

    private fun isInterior(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r in 1 until cells.height - 1 && c in 1 until cells.width - 1
}
