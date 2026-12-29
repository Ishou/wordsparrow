package com.bliss.grid.api

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isLessThan
import com.bliss.grid.domain.authoring.AuthorEntries
import com.bliss.grid.domain.authoring.AuthorEntriesResult
import com.bliss.grid.domain.authoring.AuthorEntryInput
import com.bliss.grid.domain.authoring.AuthorGridGenerator
import com.bliss.grid.domain.authoring.AuthorGridResult
import com.bliss.grid.domain.validation.GridValidator
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.minutes
import kotlin.time.measureTimedValue

/** Lists of the size authors bring still fit; the time allowed is far above the need, so that a slow machine finds the same grids. */
class AuthorGridBudgetTest {
    private val generator = AuthorGridGenerator(TestCorpus.load())

    private fun entries(words: List<String>): AuthorEntries =
        (AuthorEntries.of(words.map { AuthorEntryInput(it, "Indice de $it") }) as AuthorEntriesResult.Valid).entries

    @Test
    fun `everyday lists fit within the budget`() {
        val lists =
            listOf(
                listOf("Léa", "judo", "dragon", "licorne", "gâteau", "Médor"),
                listOf("pétanque", "loto", "buvette", "tombola", "fanfare"),
                listOf("kayak", "jazz", "wagon", "Zoé"),
                listOf("porte-clés", "Noël", "aïeul", "grand-mère", "l'été"),
            )
        val results =
            lists.map {
                measureTimedValue {
                    generator.generate(
                        entries(it),
                        seed = 1,
                        budgetMs = 10.minutes.inWholeMilliseconds,
                    )
                }
            }
        val grids = results.mapNotNull { (it.value as? AuthorGridResult.Built)?.grid }
        assertThat(grids.size).isEqualTo(lists.size)
        assertThat(grids.flatMap { GridValidator().validate(it) }).isEmpty()
        for (result in results) assertThat(result.duration).isLessThan(WIDE_LIMIT)
    }

    private companion object {
        /** Each takes one to three seconds on a small machine. */
        val WIDE_LIMIT = 2.minutes
    }
}
