package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isGreaterThan
import assertk.assertions.isLessThan
import assertk.assertions.isLessThanOrEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.grid.domain.model.Grid
import org.junit.jupiter.api.Test
import kotlin.random.Random

class LayoutLibraryFillTest {
    private val repo = ListWordRepository(DENSE_SYNTHETIC_WORDS)
    private val gen = GridGenerator(repo)
    private val constraints = GridConstraints(width = 9, height = 9, minWordLength = 2)
    private val base: Grid = gen.generate(constraints, Random(1)) ?: error("dense generation failed")
    private val fillable = GridLayout.of(gen.reconstructLayout(base, 9, 9))

    // All white: 9-letter slots, but the synthetic corpus tops out at 7.
    private val unfillable = GridLayout(List(9) { ".".repeat(9) })

    @Test
    fun `fills a library layout and keeps its shape`() {
        val grid = gen.fillFromLibrary(listOf(fillable), constraints, Random(2))?.grid
        assertThat(grid).isNotNull()
        assertThat(GridLayout.of(gen.reconstructLayout(grid!!, 9, 9))).isEqualTo(fillable)
    }

    @Test
    fun `moves on to another layout when one does not fill`() {
        repeat(8) { seed ->
            assertThat(gen.fillFromLibrary(listOf(unfillable, fillable), constraints, Random(seed))).isNotNull()
        }
    }

    @Test
    fun `only the last layout asked for lifts the word rules`() {
        val layouts = List(5) { unfillable } + fillable
        val lifted = { attempts: Int ->
            (0 until 20).map { gen.fillFromLibrary(layouts, constraints, Random(it), layoutAttempts = attempts)?.rulesLifted }
        }
        assertThat(lifted(7).toSet()).isEqualTo(setOf<Boolean?>(false))
        assertThat(lifted(6).toSet()).isEqualTo(setOf<Boolean?>(false, true))
        assertThat(lifted(3).toSet()).isEqualTo(setOf<Boolean?>(null, false, true))
    }

    @Test
    fun `layouts with few trapped letters go first when asked to`() {
        val trapping = GridLayout(List(9) { if (it % 2 == 0) "#.#.#.#.#" else "........." })
        check(fillable.hasFewTrappedLetters && !trapping.hasFewTrappedLetters)
        val lifted = { fewTrappedFirst: Boolean ->
            (0 until 20)
                .map {
                    gen
                        .fillFromLibrary(
                            List(3) {
                                trapping
                            } + fillable,
                            constraints,
                            Random(it),
                            layoutAttempts = 2,
                            fewTrappedFirst = fewTrappedFirst,
                        )?.rulesLifted
                }.toSet()
        }
        assertThat(lifted(true)).isEqualTo(setOf<Boolean?>(false))
        assertThat(lifted(false)).isEqualTo(setOf<Boolean?>(null, false, true))
    }

    @Test
    fun `gives up when no layout fills`() {
        assertThat(gen.fillFromLibrary(listOf(unfillable), constraints, Random(1))).isNull()
        assertThat(gen.fillFromLibrary(emptyList(), constraints, Random(1))).isNull()
    }

    @Test
    fun `random openings vary the first word that scoring keeps fixed`() {
        val lexicon = Lexicon(repo)

        // Distinct opening words per slot over 40 seeds, summed over the slots.
        fun openings(randomOpenings: Int): Int =
            (0 until 40)
                .flatMap { seed ->
                    val slots = SlotRegistry.build(fillable.toCells(), lexicon, 2)!!.slots
                    val acceptor = WordAcceptor(emptyMap(), ClueCooldownPolicy.Inert)
                    val csp = BitmaskCsp(slots, lexicon, acceptor, SystemClock, Random(seed), randomOpenings)
                    slots.indices.map { it to csp.orderValues(it).first() }
                }.toSet()
                .size
        assertThat(openings(1)).isGreaterThan(openings(0))
    }

    @Test
    fun `refuses a layout that refills with the same words`() {
        assertThat(LayoutMiner.refillsVaried(4) { base }).isFalse()
    }

    @Test
    fun `accepts fills that differ and refuses any that fails`() {
        val fills = (1..2).map { gen.generate(constraints, Random(100 + it)) ?: error("dense generation failed") }
        val distinct = fills.flatMap { g -> g.placements.map { it.word.text } }.toSet().size
        check(distinct >= 0.7 * fills.sumOf { it.placements.size }) { "seeds no longer give two different grids" }
        val varied = fills.iterator()
        assertThat(LayoutMiner.refillsVaried(2) { varied.next() }).isTrue()
        val broken = listOf(fills[0], null).iterator()
        assertThat(LayoutMiner.refillsVaried(2) { broken.next() }).isFalse()
    }

    @Test
    fun `admission refuses a layout that resists filling or repeats its words`() {
        assertThat(LayoutMiner.admits { null }).isFalse()
        assertThat(LayoutMiner.admits { base }).isFalse()
    }

    @Test
    fun `fills look varied when they share few words on average and never most of them`() {
        fun fill(vararg words: Int) = words.map { "W$it" }.toSet()
        val distinct = (0 until 6).map { fill(it * 4, it * 4 + 1, it * 4 + 2, it * 4 + 3) }
        assertThat(LayoutMiner.looksVaried(distinct)).isTrue()
        assertThat(LayoutMiner.looksVaried(distinct + setOf(fill(0, 1, 90, 91)))).isTrue() // half shared with one fill
        assertThat(LayoutMiner.looksVaried(distinct + setOf(fill(0, 1, 2, 91)))).isFalse() // one near-repeat, low mean
        val halfAlike = (0 until 6).map { fill(0, 1, 10 + it, 20 + it) }
        assertThat(LayoutMiner.looksVaried(halfAlike)).isFalse() // no pair above half, high mean
    }

    @Test
    fun `walks back to the airiest layout that is admitted`() {
        assertThat(LayoutMiner.airiestAdmitted(listOf(1, 2, 3, 4)) { it <= 2 }).isEqualTo(2)
        assertThat(LayoutMiner.airiestAdmitted(listOf(1, 2)) { false }).isNull()
    }

    @Test
    fun `mines a layout that is no blacker than its start and still fills`() {
        val (seed, mined) =
            (1..20).firstNotNullOf { seed -> LayoutMiner(repo).mine(constraints, Random(seed), budgetMs = 2_000L)?.let { seed to it } }
        val start = GridLayout.of(gen.reconstructLayout(gen.generate(constraints, Random(seed))!!, 9, 9))
        assertThat(blacks(mined)).isLessThanOrEqualTo(blacks(start))
        assertThat(gen.fillFromLibrary(listOf(mined), constraints, Random(3))).isNotNull()
    }

    @Test
    fun `admission stops asking for fills once two have failed`() {
        var asked = 0
        LayoutMiner.admits {
            asked++
            null
        }
        assertThat(asked).isEqualTo(2)
    }

    @Test
    fun `refining returns a less flawed layout that still fills, or nothing`() {
        val flaws = BlackMover.flaws(fillable.toCells())
        val refined = (1..10).firstNotNullOf { LayoutMiner(repo).refine(fillable, constraints, Random(it), budgetMs = 1_000L) }
        assertThat(BlackMover.flaws(refined.toCells())).isLessThan(flaws)
        assertThat(gen.fillFromLibrary(listOf(refined), constraints, Random(3))).isNotNull()
        assertThat(LayoutMiner(repo).refine(fillable, constraints, Random(1), budgetMs = 0L)).isNull()
    }

    private fun blacks(layout: GridLayout): Int = layout.rows.sumOf { row -> row.count { it == GridLayout.BLACK } }
}
