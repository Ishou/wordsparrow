package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNull
import assertk.assertions.isTrue
import com.bliss.game.application.usecases.Samples.aPos
import com.bliss.game.application.usecases.Samples.alice
import com.bliss.game.application.usecases.Samples.bob
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.domain.Letter
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceGrid
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration
import java.util.UUID

class RacerUseCasesTest {
    private val puzzle = Samples.cluedPuzzle()
    private val h = Harness(puzzle)
    private val a = PlayerId.of(userA, sessionA)
    private val b = PlayerId.of(null, sessionB)
    private val c = PlayerId.of(null, sessionC)
    private val enter = EnterRaceUseCase(h.repo)
    private val giveUp = GiveUpRaceUseCase(h.repo, h.clock)
    private val letters = WriteRaceLetterUseCase(h.repo, h.clock, h.wordValidator)

    private suspend fun waiting(): LobbyId {
        val id = h.create(sessionA, alice, userA).value.id
        h.join(id, sessionB, bob)
        SetModeUseCase(h.repo, h.clock)(id, sessionA, LobbyMode.RACE, userA)
        return id
    }

    private suspend fun racing(): LobbyId =
        waiting().also { id ->
            StartRaceUseCase(h.repo, h.provider, h.clock).byHost(id, sessionA, userA, null) { setOf(a, b) }
            h.clock.advance(Duration.ofSeconds(3))
        }

    private suspend fun join(
        id: LobbyId,
        proved: Boolean,
        code: String? = null,
    ) = h.join.invoke(
        id,
        sessionC,
        bob,
        code ?: h.repo
            .findById(id)!!
            .code.value,
        proved = proved,
    )

    private suspend fun write(
        id: LobbyId,
        position: Position,
        letter: Char,
    ) = letters(id, sessionB, b, proved = true, position, Letter(letter))

    private suspend fun finish(id: LobbyId) {
        write(id, pPos, 'P')
        write(id, aPos, 'A')
    }

    private suspend fun race(id: LobbyId): Race = h.repo.findRace(id)!!

    private fun UseCaseOutcome<*>.error(): UseCaseError = (this as UseCaseOutcome.Failure).error

    private fun UseCaseOutcome<Race>.race(): Race = (this as UseCaseOutcome.Success).result.value

    @Test
    fun `joining a race needs proof of identity, started or not, for a seat already held too`() =
        runTest {
            val id = waiting()
            assertThat(join(id, proved = false).error()).isEqualTo(UseCaseError.SessionSecretMismatch)
            assertThat(h.repo.findById(id)!!.hasJoined(c)).isFalse()
            assertThat(join(id, proved = true, code = "ZZZZZZ").error()).isEqualTo(UseCaseError.WrongCode)

            join(id, proved = true).requireSuccess()
            assertThat(join(id, proved = false).error()).isEqualTo(UseCaseError.SessionSecretMismatch)
            assertThat(h.repo.findById(id)!!.hasJoined(c)).isTrue()
        }

    @Test
    fun `a late player gets an empty grid of the same race, once they have proved who they are`() =
        runTest {
            val id = racing()
            val startedAt = race(id).lobby.game!!.startedAt
            h.clock.advance(Duration.ofMinutes(1))
            join(id, proved = true).requireSuccess()

            assertThat(enter(id, c, proved = false)).isEqualTo(race(id))
            assertThat(race(id).grids[c]).isNull()

            val race = enter(id, c, proved = true)!!
            assertThat(race).isEqualTo(race(id))
            assertThat(race.grids[c]).isEqualTo(RaceGrid(race.lobby.players.getValue(c)))
            assertThat(race.lobby.game!!.startedAt).isEqualTo(startedAt)
        }

    @Test
    fun `coming back keeps the grid, and arriving after the win waits for the next race`() =
        runTest {
            val id = racing()
            write(id, pPos, 'P')
            val before = race(id)
            assertThat(enter(id, b, proved = true)).isEqualTo(before)

            write(id, aPos, 'A')
            join(id, proved = true).requireSuccess()
            assertThat(enter(id, c, proved = true)!!.grids.keys).isEqualTo(setOf(a, b))
        }

    @Test
    fun `there is nothing to enter in the waiting room or in a shared game`() =
        runTest {
            val shared = h.create(sessionC, bob).value.id
            assertThat(enter(shared, c, proved = true)).isNull()
            assertThat(enter(waiting(), b, proved = true)!!.grids.keys).isEmpty()
        }

    @Test
    fun `giving up ends the race of one player, as activity of the lobby`() =
        runTest {
            val id = racing()
            write(id, pPos, 'P')
            h.clock.advance(Duration.ofMinutes(1))

            val race = giveUp(id, b, proved = true, puzzle.id).race()

            assertThat(race).isEqualTo(race(id))
            assertThat(race.standings(setOf(a, b)).map { it.gaveUp to it.playing }).isEqualTo(listOf(false to true, true to false))
            assertThat(race.lobby.lastActivityAt).isEqualTo(h.clock.now())

            write(id, aPos, 'A')
            assertThat(giveUp(id, b, proved = true, puzzle.id).race()).isEqualTo(race)
            assertThat(race(id)).isEqualTo(race)
        }

    @Test
    fun `giving up is dropped once finished or for another puzzle, and refused without proof or grid`() =
        runTest {
            val id = racing()
            val before = race(id)
            assertThat(giveUp(id, b, proved = false, puzzle.id).error()).isEqualTo(UseCaseError.SessionSecretMismatch)
            assertThat(giveUp(id, b, proved = true, UUID(0, 1)).race()).isEqualTo(before)
            assertThat(giveUp(id, c, proved = true, puzzle.id).error()).isEqualTo(UseCaseError.PlayerNotInLobby)
            assertThat(race(id)).isEqualTo(before)

            finish(id)
            assertThat(
                giveUp(id, b, proved = true, puzzle.id)
                    .race()
                    .grids
                    .getValue(b)
                    .gaveUp,
            ).isFalse()
            join(id, proved = true).requireSuccess()
            assertThat(giveUp(id, c, proved = true, puzzle.id).error()).isEqualTo(UseCaseError.InvalidState)
        }

    @Test
    fun `leaving takes an unfinished grid away and keeps a finished one`() =
        runTest {
            val id = racing()
            finish(id)

            h.leave(id, sessionB, b).requireSuccess()
            h.leave(id, sessionA, a).requireSuccess()

            assertThat(race(id).grids.keys).isEqualTo(setOf(b))
        }
}
