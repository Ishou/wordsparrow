package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEqualTo
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.carol
import com.bliss.game.api.RaceSamples.finishes
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.api.RaceSamples.word
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Player
import com.bliss.game.domain.Position
import com.bliss.game.domain.Race
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.advanceTimeBy
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.util.UUID

@OptIn(ExperimentalCoroutinesApi::class)
class LiveRacesTest {
    private class Fixture(
        val test: TestScope,
    ) {
        val clock =
            object : Clock {
                override fun now() = at.plusMillis(test.testScheduler.currentTime)
            }
        val repo = InMemoryLobbyRepository()
        val sessions = SessionManager()
        var checks = 0
        var check: suspend () -> Boolean = { true }
        private val words =
            object : WordValidator {
                override suspend fun isWordCorrect(
                    puzzleId: UUID,
                    letters: Map<Position, Letter>,
                ): Boolean {
                    checks++
                    return check()
                }
            }
        private val puzzles =
            object : PuzzleProvider {
                override suspend fun fetch(
                    width: Int,
                    height: Int,
                    ownerSessionId: SessionId,
                ): GamePuzzle = RaceSamples.puzzle(UUID.randomUUID())
            }
        val live = LiveRaces(repo, repo, sessions, puzzles, words, clock, test.backgroundScope)

        fun connect(
            player: Player,
            proved: Boolean = true,
        ) = RecordingSocket().also { socket ->
            sessions.register(lobbyId, socket)
            player.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
            sessions.bindSession(lobbyId, socket, player.sessionId.value, proved)
        }

        fun Player.racer(proved: Boolean = true) = LiveRaces.Racer(lobbyId, sessionId, playerId, proved)

        suspend fun change(rule: (Race) -> Race) = repo.mutateRace(lobbyId, rule)!!

        suspend fun write(
            player: Player,
            position: Position,
            puzzleId: UUID? = null,
        ) = live.write(player.racer(), position, word.getValue(position), puzzleId)

        suspend fun puzzle() = repo.findRace(lobbyId)!!.puzzleId()
    }

    private val first = Position(0, 1)
    private val last = Position(0, 2)

    private fun racing(block: suspend Fixture.() -> Unit) =
        runTest {
            Fixture(this).run {
                repo.save(RaceSamples.waiting())
                change { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3))!! }
                // The server has been there since before the race.
                change { it.copy(lobby = it.lobby.copy(lastActivityAt = at)) }
                block()
            }
        }

    private fun List<JsonObject>.types() = map { it.type }

    private fun JsonObject.of(player: Player) =
        getValue("race")
            .jsonObject
            .getValue("standings")
            .jsonArray
            .map { it.jsonObject }
            .single { it.getValue("playerId").jsonPrimitive.content == player.playerId.value }

    @Test
    fun `letters go to the connections that have proved to be their player, the others get the standings`() =
        racing {
            val phone = connect(bob)
            val computer = connect(bob)
            val unproved = connect(bob, proved = false)
            val alices = connect(alice)

            write(bob, first)
            write(bob, last)

            for (own in listOf(phone, computer)) {
                assertThat(own.received().types()).containsExactly("cellUpdated", "cellUpdated", "wordLocked", "gameSolved", "raceState")
            }
            for (other in listOf(unproved, alices)) assertThat(other.received().types()).containsExactly("raceState")
        }

    @Test
    fun `a write without proof is refused and tells nobody`() =
        racing {
            val socket = connect(bob)

            val outcome = live.write(bob.racer(proved = false), first, Letter('P'), null)

            assertThat((outcome as UseCaseOutcome.Failure).error).isEqualTo(UseCaseError.SessionSecretMismatch)
            assertThat(socket.received()).isEmpty()
        }

    @Test
    fun `the standings are those of the time they are sent, not of the time the check was asked`() =
        racing {
            val alices = connect(alice)
            connect(bob)
            write(bob, first)
            check = {
                change { it.giveUp(alice.playerId, it.puzzleId(), at)!! }
                true
            }

            write(bob, last)

            val state = alices.received().single()
            assertThat(
                state
                    .of(alice)
                    .getValue("gaveUp")
                    .jsonPrimitive.content,
            ).isEqualTo("true")
            assertThat(
                state
                    .of(bob)
                    .getValue("rank")
                    .jsonPrimitive.content,
            ).isEqualTo("1")
            // Bob's finish leaves nobody playing.
            assertThat(state.getValue("race").jsonObject.getValue("nextStartAt")).isNotEqualTo(JsonNull)
        }

    @Test
    fun `a letter of a race that the host has replaced during the check is not told in the new one`() =
        racing {
            connect(alice)
            val socket = connect(bob)
            write(bob, first)
            socket.received()
            check = {
                assertThat(live.start(lobbyId, alice.sessionId, alice.userId, puzzle())).isInstanceOf<UseCaseOutcome.Success<*>>()
                false
            }

            write(bob, last)

            assertThat(socket.received().types()).containsExactly("gameStarted", "raceState")
        }

    @Test
    fun `a letter already replaced from another device is not told`() =
        racing {
            val socket = connect(bob)
            write(bob, first)
            socket.received()
            check = {
                check = { false }
                live.write(bob.racer(), last, Letter('Z'), null)
                false
            }

            write(bob, last)

            val told = socket.received().filter { it.type == "cellUpdated" }
            assertThat(told.map { it.getValue("letter").jsonPrimitive.content }).containsExactly("Z")
        }

    @Test
    fun `giving up is told to everybody and may start the countdown`() =
        racing {
            connect(alice)
            val socket = connect(bob)
            live.giveUp(alice.racer(), puzzle())
            live.giveUp(bob.racer(), puzzle())

            val (one, two) = socket.received()
            assertThat(one.getValue("race").jsonObject.getValue("nextStartAt")).isEqualTo(JsonNull)
            assertThat(two.getValue("race").jsonObject.getValue("nextStartAt")).isNotEqualTo(JsonNull)
        }

    @Test
    fun `somebody who comes back with a full right grid finishes without typing again`() =
        racing {
            val alices = connect(alice)
            change { it.writes(bob) }
            val socket = connect(bob)

            live.enter(bob.racer())
            live.arrived(bob.racer())
            test.runCurrent()

            assertThat(socket.received().types()).containsExactly("raceState", "wordLocked", "gameSolved", "raceState")
            assertThat(
                alices
                    .received()
                    .last()
                    .of(bob)
                    .getValue("percent")
                    .jsonPrimitive.content,
            ).isEqualTo("100")
        }

    @Test
    fun `a finish found by the former server is shown by the new one`() =
        racing {
            change { it.writes(bob) }
            check = {
                change { it.finishes(bob) }
                true
            }
            val socket = connect(bob)

            live.arrived(bob.racer())
            test.advanceTimeBy(1)

            assertThat(socket.received().types()).containsExactly("raceState", "lobbyState")
        }

    @Test
    fun `somebody who arrives late gets a grid, with proof only`() =
        racing {
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            live.enter(carol.racer(proved = false))
            assertThat(repo.findRace(lobbyId)!!.grids.keys).isEqualTo(setOf(alice.playerId, bob.playerId))

            live.enter(carol.racer())
            assertThat(repo.findRace(lobbyId)!!.grids.keys).isEqualTo(setOf(alice.playerId, bob.playerId, carol.playerId))
        }

    @Test
    fun `a last word that could not be checked is checked again by itself`() =
        racing {
            val socket = connect(bob)
            write(bob, first)
            check = { error("grid is away") }
            write(bob, last)
            assertThat(socket.received().types()).containsExactly("cellUpdated", "cellUpdated")

            test.advanceTimeBy(5_001)
            assertThat(socket.received()).isEmpty()
            check = { true }
            test.advanceTimeBy(5_001)
            assertThat(socket.received().types()).containsExactly("wordLocked", "gameSolved", "raceState")

            checks = 0
            test.advanceTimeBy(60_000)
            assertThat(checks).isEqualTo(0)
        }

    @Test
    fun `the checks go on more slowly for as long as the player is there`() =
        racing {
            val socket = connect(bob)
            write(bob, first)
            check = { error("grid is away") }
            write(bob, last)
            checks = 0
            test.advanceTimeBy(15_001)
            assertThat(checks).isEqualTo(3)
            test.advanceTimeBy(60_000)
            assertThat(checks).isEqualTo(5)

            write(bob, last)
            checks = 0
            test.advanceTimeBy(45_001)
            assertThat(checks).isEqualTo(3)

            socket.received()
            check = { true }
            test.advanceTimeBy(30_001)
            assertThat(socket.received().types()).containsExactly("wordLocked", "gameSolved", "raceState")
        }

    @Test
    fun `the checks stop after a few failures once the player has gone`() =
        racing {
            val socket = connect(bob)
            write(bob, first)
            check = { error("grid is away") }
            write(bob, last)
            checks = 0
            sessions.unregister(lobbyId, socket)
            test.advanceTimeBy(600_000)
            assertThat(checks).isEqualTo(3)
        }
}
