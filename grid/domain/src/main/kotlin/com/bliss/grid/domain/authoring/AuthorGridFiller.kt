package com.bliss.grid.domain.authoring

import com.bliss.grid.domain.generation.BitmaskCsp
import com.bliss.grid.domain.generation.Clock
import com.bliss.grid.domain.generation.ClueCooldownPolicy
import com.bliss.grid.domain.generation.GenerationKnobs
import com.bliss.grid.domain.generation.GridConstraints
import com.bliss.grid.domain.generation.Lexicon
import com.bliss.grid.domain.generation.SlotAxis
import com.bliss.grid.domain.generation.SlotRegistry
import com.bliss.grid.domain.generation.SurfaceLemmas
import com.bliss.grid.domain.generation.WordAcceptor
import com.bliss.grid.domain.generation.luby
import com.bliss.grid.domain.model.Grid
import kotlin.random.Random

internal const val SHORTEST_WORD = 2

/** Completes a laid-out board with words of the lexicon, under the rules of every other grid. */
internal class AuthorGridFiller(
    private val lexicon: Lexicon,
    private val surfaceLemmas: SurfaceLemmas,
    private val cooldownPolicy: ClueCooldownPolicy,
    private val clock: Clock,
    private val deadlineNs: Long,
) {
    fun fill(
        board: AuthorBoard,
        random: Random,
        attempts: Int,
    ): Grid? {
        val constraints = GridConstraints(board.width, board.height, SHORTEST_WORD)
        for (attempt in 1..attempts) {
            val slots = SlotRegistry.build(board.toCells(), lexicon, SHORTEST_WORD)?.slots ?: return null
            val acceptor =
                WordAcceptor(constraints.effectiveThemeLimits, cooldownPolicy, surfaceLemmas, pluralsLast = constraints.pluralsLast)
            for (slot in slots) {
                val owners = if (slot.axis == SlotAxis.HORIZONTAL) board.acrossWord else board.downWord
                val word = owners[slot.row * board.width + slot.col]?.word
                if (word == null) {
                    slot.domain = lexicon.maskWithoutLongConjugations(slot.length)
                } else {
                    slot.assigned = word
                    slot.chosenClue = word.clues.first()
                    acceptor.recordPlacement(word, word.clues.first())
                }
            }
            val csp = BitmaskCsp(slots, lexicon, acceptor, clock, Random(random.nextLong()))
            if (!csp.initialArcConsistency()) return null
            when (csp.search(deadlineNs, GenerationKnobs.BASE_BUDGET_BACKTRACKS * luby(attempt)) { false }) {
                BitmaskCsp.Result.OK -> return Grid.fromPlacements(board.width, board.height, SlotRegistry.toPlacements(slots))
                BitmaskCsp.Result.TIMEOUT -> return null
                BitmaskCsp.Result.BUDGET_EXCEEDED -> continue
            }
        }
        return null
    }
}
