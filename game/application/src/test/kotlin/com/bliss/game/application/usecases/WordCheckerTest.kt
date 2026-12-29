package com.bliss.game.application.usecases

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.hasClass
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.Samples.aPos
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import org.slf4j.helpers.NOPLogger
import java.util.UUID

class WordCheckerTest {
    private val puzzle = Samples.cluedPuzzle()
    private val letters = mapOf(pPos to Letter('P'), aPos to Letter('A'))
    private val player = PlayerId.of(null, sessionA)

    @Test
    fun `a check that is cancelled is not taken for one that failed`() =
        runTest {
            val checker = WordChecker(validator { throw CancellationException("gone") }, NOPLogger.NOP_LOGGER)

            assertFailure { checker.check(LobbyId("7gQ2xK9p"), puzzle, aPos, letters, emptySet()) }
                .hasClass(CancellationException::class)
        }

    @Test
    fun `a cell of a shared game whose letter changed during the check is not locked`() =
        runTest {
            val h = Harness(puzzle)
            val id = h.create(sessionA, alice).value.id
            h.start(id, sessionA)
            h.update(id, sessionA, player, pPos, Letter('P'))
            val changes = validator { h.update(id, sessionA, player, aPos, Letter('Z')).requireSuccess() }

            val events = UpdateCellUseCase(h.repo, h.clock, changes)(id, sessionA, player, aPos, Letter('A')).requireSuccess().events

            assertThat(events.filterIsInstance<LobbyEvent.WordLocked>().single().positions).isEqualTo(setOf(pPos))
            val game = h.repo.findById(id)!!.game!!
            assertThat(game.lockedPositions.keys - pPos).isEmpty()
            assertThat(game.entries[aPos]?.letter).isEqualTo(Letter('Z'))
        }

    /** Finds every word right, after [action]. */
    private fun validator(action: suspend () -> Unit) =
        object : WordValidator {
            override suspend fun isWordCorrect(
                puzzleId: UUID,
                word: Map<Position, Letter>,
            ): Boolean {
                action()
                return true
            }
        }
}
