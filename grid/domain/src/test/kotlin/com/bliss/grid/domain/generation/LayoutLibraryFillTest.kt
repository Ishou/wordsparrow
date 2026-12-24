package com.bliss.grid.domain.generation

import assertk.assertThat
import assertk.assertions.isEqualTo
import assertk.assertions.isGreaterThan
import assertk.assertions.isNotNull
import assertk.assertions.isNull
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
        val grid = gen.fillFromLibrary(listOf(fillable), constraints, Random(2))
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
}
