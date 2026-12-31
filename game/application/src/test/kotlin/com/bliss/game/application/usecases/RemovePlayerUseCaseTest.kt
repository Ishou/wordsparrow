package com.bliss.game.application.usecases

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import assertk.assertions.isTrue
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.usecases.Samples.pPos
import com.bliss.game.application.usecases.Samples.sessionA
import com.bliss.game.application.usecases.Samples.sessionB
import com.bliss.game.application.usecases.Samples.sessionC
import com.bliss.game.application.usecases.Samples.userA
import com.bliss.game.application.usecases.Samples.userB
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.UserId
import kotlinx.coroutines.test.runTest
import org.junit.jupiter.api.Test
import java.time.Duration

class RemovePlayerUseCaseTest {
    private val h = Harness()
    private val remove = RemovePlayerUseCase(h.repo, h.repo, h.clock)
    private val bob = PlayerId.of(null, sessionB)

    private fun UseCaseOutcome<*>.events(): List<LobbyEvent> = (this as UseCaseOutcome.Success).result.events

    private fun UseCaseOutcome<*>.error(): UseCaseError = (this as UseCaseOutcome.Failure).error

    private suspend fun stored(id: LobbyId): Lobby = h.repo.findById(id)!!

    /** Alice hosts, Bob has joined. */
    private suspend fun together(host: UserId? = null): Lobby {
        val id = h.create(sessionA, Samples.alice, host).value.id
        h.join(id, sessionB, Samples.bob)
        return stored(id)
    }

    @Test
    fun `the host frees a seat and the code changes with it`() =
        runTest {
            val before = together()
            h.clock.advance(Duration.ofMinutes(1))

            val outcome = remove(before.id, sessionA, null, bob)

            val after = stored(before.id)
            assertThat(after.code).isNotEqualTo(before.code)
            assertThat(after).isEqualTo(before.removing(bob, after.code, h.clock.now()))
            assertThat(outcome.events()).containsExactly(LobbyEvent.PlayerLeft(sessionB, bob), LobbyEvent.CodeRotated(after.code))
        }

    @Test
    fun `whoever is removed loses the game from their list, and comes in again with the new code only`() =
        runTest {
            val id = together().id
            h.join.invoke(id, sessionC, Pseudonym("Carol"), stored(id).code.value, userB)
            h.start(id, sessionA)
            val old = stored(id).code.value
            for (seated in listOf(1, 0)) {
                assertThat(h.repo.findBySessionId(sessionB)).hasSize(seated)
                assertThat(h.repo.findByUserId(userB)).hasSize(seated)
                remove(id, sessionA, null, bob)
                remove(id, sessionA, null, PlayerId.of(userB, sessionC))
            }

            for (code in listOf(null, old)) {
                assertThat(h.joinWithCode(id, sessionB, Samples.bob, code).error()).isEqualTo(UseCaseError.WrongCode)
            }
            h.join(id, sessionB, Samples.bob)
            assertThat(stored(id).hasJoined(bob)).isTrue()
        }

    @Test
    fun `a friend who came in twice keeps their other seat`() =
        runTest {
            val id = together().id
            h.join(id, sessionC, Samples.bob)

            remove(id, sessionA, null, PlayerId.of(null, sessionC))

            assertThat(stored(id).players.keys).isEqualTo(setOf(PlayerId.of(null, sessionA), bob))
        }

    @Test
    fun `the code changes even when the player has just gone, or was never there`() =
        runTest {
            val id = together().id
            h.leave(id, sessionB, bob)
            for (removed in listOf(bob, bob, PlayerId.of(userB, sessionC))) {
                val before = stored(id)
                val events = remove(id, sessionA, null, removed).events()
                assertThat(stored(id).code).isNotEqualTo(before.code)
                assertThat(events).containsExactly(LobbyEvent.CodeRotated(stored(id).code))
                assertThat(stored(id).players).isEqualTo(before.players)
            }
        }

    @Test
    fun `only the host removes, and never themselves, whichever of their devices asks`() =
        runTest {
            for (mode in LobbyMode.entries) {
                val id = together(userA).id
                h.repo.mutate(id) { it.copy(mode = mode) }
                val before = stored(id)
                val host = PlayerId.of(userA, sessionA)

                assertThat(remove(id, sessionB, null, host).error()).isEqualTo(UseCaseError.NotOwner)
                assertThat(remove(id, sessionA, null, bob).error()).isEqualTo(UseCaseError.NotOwner)
                assertThat(remove(id, sessionA, userB, bob).error()).isEqualTo(UseCaseError.NotOwner)
                assertThat(remove(id, sessionC, userA, host).error()).isEqualTo(UseCaseError.InvalidState)
                assertThat(stored(id)).isEqualTo(before)
                assertThat(remove(id, sessionC, userA, bob).events().size).isEqualTo(2)
            }
            assertThat(remove(LobbyId.generate(), sessionA, null, bob).error()).isEqualTo(UseCaseError.LobbyNotFound)
        }

    @Test
    fun `the letters and words of a shared game stay, under the player who found them`() =
        runTest {
            val id = together().id
            h.start(id, sessionA)
            h.update(id, sessionB, bob, pPos, Letter('P'))
            h.repo.mutate(id) { it.copy(game = it.game!!.copy(lockedPositions = mapOf(pPos to bob))) }
            val game = stored(id).game

            remove(id, sessionA, null, bob)

            assertThat(stored(id).game).isEqualTo(game)
        }

    @Test
    fun `in a race the grid goes with the seat`() =
        runTest {
            val id = together().id
            h.repo.mutate(id) { it.copy(mode = LobbyMode.RACE) }
            h.repo.mutateRace(id) { it.start(Samples.puzzle(), it.lobby.players.keys, h.clock.now()) }

            remove(id, sessionA, null, bob)

            val race = h.repo.findRace(id)!!
            assertThat(race.grids.keys).isEqualTo(setOf(PlayerId.of(null, sessionA)))
            assertThat(race.lobby.players.keys).isEqualTo(race.grids.keys)
        }
}
