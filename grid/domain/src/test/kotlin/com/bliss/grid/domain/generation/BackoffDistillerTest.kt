package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isLessThan
import assertk.assertions.isNotNull
import org.junit.jupiter.api.Test
import kotlin.random.Random

class BackoffDistillerTest {
    private val structLex = structuralLexicon(maxLen = 30)
    private val minLen = 2
    private val w = 15
    private val h = 15

    private fun longestRun(cells: CellArray): Int {
        var best = 0
        for (r in 0 until h) {
            var run = 0
            for (c in 0 until w) {
                run = if (cells.isBlack(r, c)) 0 else run + 1
                if (run > best) best = run
            }
        }
        for (c in 0 until w) {
            var run = 0
            for (r in 0 until h) {
                run = if (cells.isBlack(r, c)) 0 else run + 1
                if (run > best) best = run
            }
        }
        return best
    }

    private val cap = 13

    /** A dense starting layout: runs <= 10 (< cap, so it "fills"), denser than the distilled frontier. */
    private fun denseStart(): CellArray {
        for (s in 0L until 30L) {
            val cells =
                TemplateSynthesizer.synthesize(
                    w,
                    h,
                    minLen,
                    maxRun = 10,
                    blackFraction = 0.28,
                    random = Random(s),
                    structLex = structLex,
                )
            if (cells != null) return cells
        }
        error("no dense start")
    }

    @Test
    fun `distill whitens blacks while keeping the board fillable`() {
        val start = denseStart()
        val startBlacks = start.countBlack()
        val fills: (CellArray) -> Boolean = { longestRun(it) <= cap }
        check(fills(start)) { "dense start should fill under cap $cap" }

        val result = BackoffDistiller.distill(start, minLen, structLex, fills)

        // Airier than the start.
        assertThat(result.countBlack()).isLessThan(startBlacks)
        // Still structurally valid and still "fills".
        assertThat(SlotRegistry.build(result, structLex, minLen)).isNotNull()
        check(fills(result)) { "result must still fill" }
        // Start is untouched (distillation ran on a copy).
        assertThat(start.countBlack()).isEqualTo(startBlacks)
    }

    @Test
    fun `distill reaches a local optimum - no further interior removal keeps it fillable`() {
        val fills: (CellArray) -> Boolean = { longestRun(it) <= cap }
        val result = BackoffDistiller.distill(denseStart(), minLen, structLex, fills)
        // Removing any remaining interior black would break structural validity or the fill check.
        for (r in 1 until h) {
            for (c in 1 until w) {
                if (!result.isBlack(r, c)) continue
                val probe = result.copy()
                probe.set(r, c, CellArray.EMPTY)
                check(SlotRegistry.build(probe, structLex, minLen) == null || !fills(probe)) {
                    "black at ($r,$c) was removable but distillation stopped -- not a local optimum"
                }
            }
        }
    }

    @Test
    fun `distill keeps a layout that cannot be thinned unchanged`() {
        val start = denseStart()
        val never: (CellArray) -> Boolean = { false } // no removal ever "fills"
        val result = BackoffDistiller.distill(start, minLen, structLex, never)
        assertThat(result.countBlack()).isEqualTo(start.countBlack())
    }

    private fun isInteriorBlack(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean = r in 1 until h - 1 && c in 1 until w - 1 && cells.isBlack(r, c)

    private fun inInteriorPair(
        cells: CellArray,
        r: Int,
        c: Int,
    ): Boolean =
        isInteriorBlack(cells, r, c) &&
            listOf(r - 1 to c, r + 1 to c, r to c - 1, r to c + 1).any { (nr, nc) -> isInteriorBlack(cells, nr, nc) }

    @Test
    fun `distill tries zigzags first, then side-by-side interior blacks, then the rest`() {
        val start = denseStart()
        val interior = (1 until h).flatMap { r -> (1 until w).map { c -> r to c } }.filter { (r, c) -> start.isBlack(r, c) }
        val tried = mutableListOf<Pair<Int, Int>>()

        BackoffDistiller.distill(start, minLen, structLex) { probe ->
            tried += interior.single { (r, c) -> !probe.isBlack(r, c) }
            false
        }

        val ranks =
            tried.map { (r, c) ->
                when {
                    BackoffDistiller.zigzagsThrough(start, r, c) > 0 -> 0
                    inInteriorPair(start, r, c) -> 1
                    else -> 2
                }
            }
        check(ranks.toSet() == setOf(0, 1, 2)) { "start needs one removable black of each kind, was $ranks" }
        assertThat(ranks).isEqualTo(ranks.sorted())
    }

    private fun board(vararg rows: String): CellArray =
        CellArray(rows.first().length, rows.size).also { cells ->
            rows.forEachIndexed { r, row -> row.forEachIndexed { c, ch -> if (ch == '#') cells.set(r, c, CellArray.BLACK) } }
        }

    @Test
    fun `zigzagsThrough counts the chains that turn back, from the turn and from both ends`() {
        val vee = board(".....", ".#.#.", "..#..", ".....")
        val chevron = board(".....", "..#..", "...#.", "..#..", ".....")

        assertThat(listOf(1 to 1, 2 to 2, 1 to 3).map { (r, c) -> BackoffDistiller.zigzagsThrough(vee, r, c) }).isEqualTo(listOf(1, 1, 1))
        assertThat(
            listOf(1 to 2, 2 to 3, 3 to 2).map { (r, c) ->
                BackoffDistiller.zigzagsThrough(chevron, r, c)
            },
        ).isEqualTo(listOf(1, 1, 1))
    }

    @Test
    fun `zigzagsThrough ignores straight diagonals and the boundary skeleton`() {
        val diagonal = board(".....", ".#...", "..#..", "...#.")
        val skeleton = board("#.#..", ".#...", "#....")

        assertThat(BackoffDistiller.zigzagsThrough(diagonal, 2, 2)).isEqualTo(0)
        assertThat(BackoffDistiller.zigzagsThrough(skeleton, 1, 1)).isEqualTo(0)
    }

    @Test
    fun `countZigzags counts each chain once and a layout above the printed rate is refused`() {
        val vee = arrayOf(".....", ".#.#.", "..#..", ".....")
        val twoVees = arrayOf(".....", ".#.#.", "..#..", ".#.#.", ".....")

        assertThat(BackoffDistiller.countZigzags(board(*vee))).isEqualTo(1)
        assertThat(LayoutMiner.fewZigzags(board(*vee))).isEqualTo(true)
        assertThat(BackoffDistiller.countZigzags(board(*twoVees))).isEqualTo(4)
        assertThat(LayoutMiner.fewZigzags(board(*twoVees))).isEqualTo(false)
    }
}
