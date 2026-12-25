package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import assertk.assertions.isLessThan
import assertk.assertions.isNotNull
import org.junit.jupiter.api.Test
import kotlin.random.Random

class BlackMoverTest {
    private val structLex = structuralLexicon(maxLen = 30)
    private val minLen = 2

    private fun board(vararg rows: String): CellArray = GridLayout(rows.toList()).toCells()

    private fun shape(cells: CellArray): GridLayout = GridLayout.of(cells)

    private fun start(): CellArray =
        (0L until 30L).firstNotNullOf { seed ->
            TemplateSynthesizer.synthesize(15, 15, minLen, maxRun = 10, blackFraction = 0.28, random = Random(seed), structLex = structLex)
        }

    private fun improve(
        start: CellArray,
        steps: Int,
        fills: (CellArray) -> Boolean,
    ): List<CellArray> {
        var left = steps
        return BlackMover.improve(start, minLen, structLex, Random(7), { left-- > 0 }, fills)
    }

    @Test
    fun `flaws rank an interior pair above an edge pair above blacks that do not touch`() {
        val apart = BlackMover.flaws(board(".......", ".#.....", ".......", "....#..", ".......", "......."))
        val edge = BlackMover.flaws(board(".......", ".......", ".......", ".......", "...#...", "...#..."))
        val interior = BlackMover.flaws(board(".......", ".......", "...#...", "...#...", ".......", "......."))
        assertThat(edge).isGreaterThan(apart)
        assertThat(interior).isGreaterThan(edge)
    }

    @Test
    fun `flaws count a black resting on the skeleton but not the skeleton itself`() {
        val resting = BlackMover.flaws(board("...#...", "...#...", ".......", ".......", ".......", "......."))
        val apart = BlackMover.flaws(board("...#...", ".......", ".......", "...#...", ".......", "......."))
        val skeleton = BlackMover.flaws(board("...##..", ".......", ".......", ".......", ".......", "......."))
        assertThat(resting).isGreaterThan(apart)
        assertThat(skeleton).isLessThan(resting)
    }

    @Test
    fun `flaws prefer one long word over two middling ones for the same blacks`() {
        val even = BlackMover.flaws(board("...........", ".....#.....", "..........."))
        val oneLong = BlackMover.flaws(board("...........", "....#......", "..........."))
        assertThat(oneLong).isLessThan(even)
    }

    @Test
    fun `improve lowers the flaws and every step stays valid and fillable`() {
        val start = start()
        val before = shape(start)
        val fills: (CellArray) -> Boolean = { cells -> shape(cells).rows.none { ".".repeat(12) in it } }

        val steps = improve(start, 400, fills)

        assertThat(steps.minOf(BlackMover::flaws)).isLessThan(BlackMover.flaws(start))
        steps.drop(1).forEach { cells ->
            assertThat(SlotRegistry.build(cells, structLex, minLen)).isNotNull()
            check(fills(cells)) { "a step that does not fill was kept" }
        }
        assertThat(shape(start)).isEqualTo(before)
    }

    @Test
    fun `improve leaves row 0 and column 0 alone`() {
        val start = start()
        val last = shape(improve(start, 400) { true }.last())
        assertThat(last.rows.first()).isEqualTo(shape(start).rows.first())
        assertThat(last.rows.map { it.first() }).isEqualTo(shape(start).rows.map { it.first() })
    }

    @Test
    fun `improve keeps only the start when nothing fills`() {
        val start = start()
        assertThat(improve(start, 50) { false }.map(::shape)).containsExactly(shape(start))
    }
}
