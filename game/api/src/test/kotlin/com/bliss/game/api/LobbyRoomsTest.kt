package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isInstanceOf
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNull
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.carol
import com.bliss.game.api.RaceSamples.finishes
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.usecases.ReturnToSalonUseCase
import com.bliss.game.application.usecases.StartRaceUseCase
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.Race
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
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
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LobbyRoomsTest {
    private class Fixture(
        val test: TestScope,
    ) {
        val clock =
            object : Clock {
                override fun now() = at.plusMillis(test.testScheduler.currentTime)
            }
        val repo = InMemoryLobbyRepository()
        val sessions = SessionManager()
        var fetch: suspend () -> GamePuzzle = { RaceSamples.puzzle(UUID.randomUUID()) }
        private val puzzles =
            object : PuzzleProvider {
                override suspend fun fetch(
                    width: Int,
                    height: Int,
                    ownerSessionId: SessionId,
                ): GamePuzzle = fetch()
            }
        val startRace = StartRaceUseCase(repo, puzzles, clock)
        val rooms = LobbyRooms(repo, repo, sessions, startRace, clock, test.backgroundScope)

        fun connect(
            player: Player?,
            proved: Boolean = true,
        ) = RecordingSocket().also { socket ->
            sessions.register(lobbyId, socket)
            player?.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
            player?.let { sessions.bindSession(lobbyId, socket, it.sessionId.value, proved) }
        }

        suspend fun change(rule: (Race) -> Race) = repo.mutateRace(lobbyId, rule)!!

        suspend fun giveUp(player: Player) {
            change { it.giveUp(player.playerId, it.puzzleId(), clock.now())!! }
            rooms.changed(lobbyId, RaceEvent.GIVE_UP)
        }

        suspend fun puzzle() = repo.findRace(lobbyId)!!.puzzleId()
    }

    private fun racing(
        vararg players: Player = arrayOf(alice, bob),
        block: suspend Fixture.() -> Unit,
    ) = runTest {
        Fixture(this).run {
            repo.save(RaceSamples.waiting(*players))
            change { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3))!! }
            block()
        }
    }

    private val JsonObject.game get() = getValue("game").jsonObject

    private fun JsonObject.letters() =
        game.getValue("entries").jsonArray.map {
            it.jsonObject
                .getValue("letter")
                .jsonPrimitive.content
        }

    private fun JsonObject.nextStartAt() = (this["race"] ?: game["race"])!!.jsonObject.getValue("nextStartAt")

    private fun List<JsonObject>.countsDown() = last().nextStartAt() != JsonNull

    @Test
    fun `a snapshot shows its own grid to a connection that has proved it, and to no other`() =
        racing {
            val bobs = connect(bob)
            val unproved = connect(bob, proved = false)
            val alices = connect(alice)
            val stranger = connect(null)
            change { it.writes(bob) }

            rooms.snapshot(lobbyId)
            rooms.snapshotTo(lobbyId, bobs)

            assertThat(bobs.received().map { it.letters() }).containsExactly(listOf("P", "A"), listOf("P", "A"))
            for (other in listOf(unproved, alices, stranger)) assertThat(other.received().single().letters()).isEmpty()
        }

    @Test
    fun `nobody learns which cell another looks at in a race`() =
        racing {
            sessions.recordPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 1, "across"))
            val socket = connect(bob)
            rooms.snapshot(lobbyId)
            sessions.recordPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 2, "across"))
            sessions.broadcastPresence(lobbyId, bob.sessionId.value, PresencePosition(0, 2, "across"))
            rooms.snapshot(lobbyId)

            val (first, focus, second) = socket.received()
            assertThat(focus.getValue("row")).isEqualTo(JsonNull)
            assertThat(focus.getValue("direction")).isEqualTo(JsonNull)
            for (snapshot in listOf(first, second)) {
                val here =
                    snapshot.game
                        .getValue("presence")
                        .jsonArray
                        .single()
                        .jsonObject
                assertThat(here.getValue("row")).isEqualTo(JsonNull)
            }

            repo.mutate(lobbyId) { it.copy(mode = LobbyMode.TOGETHER) }
            rooms.snapshot(lobbyId)
            assertThat(sessions.getPresence(lobbyId).values.single()).isEqualTo(PresencePosition(null, null, null))
        }

    @Test
    fun `frames of one lobby are read and sent one at a time`() =
        racing {
            val socket = connect(bob)
            val starting =
                test.launch {
                    startRace.byHost(
                        lobbyId,
                        alice.sessionId,
                        alice.userId,
                        puzzle(),
                        rooms.startTurn(lobbyId),
                    ) { setOf(alice.playerId, bob.playerId) }
                }
            val telling = List(5) { test.launch { rooms.changed(lobbyId) } }
            (telling + starting).forEach { it.join() }

            val frames = socket.received()
            val started = frames.indexOfFirst { it.type == "gameStarted" }
            assertThat(frames[started + 1].type).isEqualTo("raceState")
            assertThat(frames).hasSize(7)
        }

    @Test
    fun `a slow frame is never overtaken by a newer one`() =
        racing {
            val socket = connect(bob)
            socket.slow = 1.seconds
            val telling = test.launch { rooms.changed(lobbyId) }
            test.runCurrent()
            change { it.writes(bob).giveUp(bob.playerId, it.puzzleId(), at)!! }
            rooms.snapshot(lobbyId)
            telling.join()

            assertThat(socket.received().map { it.type }).containsExactly("raceState", "lobbyState")
        }

    @Test
    fun `the next race starts 10 seconds after nobody plays, won or not`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            val first = puzzle()
            giveUp(alice)
            assertThat(socket.received().countsDown()).isEqualTo(false)
            giveUp(bob)
            assertThat(
                socket
                    .received()
                    .last()
                    .nextStartAt()
                    .jsonPrimitive.content,
            ).isEqualTo(clock.now().plusSeconds(10).toString())

            test.advanceTimeBy(9_999)
            assertThat(puzzle()).isEqualTo(first)
            test.advanceTimeBy(2)
            test.runCurrent()

            assertThat(puzzle()).isNotEqualTo(first)
            val frames = socket.received()
            assertThat(frames.map { it.type }).containsExactly("gameStarted", "raceState")
            assertThat(frames.countsDown()).isEqualTo(false)
        }

    @Test
    fun `a countdown stops when somebody plays again, and does not begin at an arrival`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            giveUp(alice)
            giveUp(bob)
            val first = puzzle()
            val late = connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            change { it.enter(carol.playerId)!! }
            rooms.changed(lobbyId)
            assertThat(socket.received().countsDown()).isEqualTo(false)

            test.advanceTimeBy(20_000)
            assertThat(puzzle()).isEqualTo(first)

            sessions.unregister(lobbyId, late)
            rooms.changed(lobbyId)
            assertThat(socket.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `a lost player still plays for the grace, then the countdown begins, unless they are back`() =
        racing {
            val bobs = connect(bob)
            val watching = connect(carol)
            repo.mutate(lobbyId) { it.copy(players = it.players + (carol.playerId to carol)) }
            val alices = connect(alice)
            giveUp(alice)

            fun lose() = rooms.lost(lobbyId, bob.playerId)

            val first = lose()
            sessions.unregister(lobbyId, bobs)
            assertThat(rooms.racers(lobbyId)).isEqualTo(setOf(alice.playerId, bob.playerId, carol.playerId))
            val back = connect(bob)
            val second = lose()
            sessions.unregister(lobbyId, back)
            watching.received()

            rooms.absent(lobbyId, bob.playerId, first)
            assertThat(watching.received()).isEmpty()
            rooms.absent(lobbyId, bob.playerId, second)
            assertThat(watching.received().countsDown()).isEqualTo(true)
            assertThat(alices.received().countsDown()).isEqualTo(true)
        }

    @Test
    fun `a start that fails at the end of the countdown leaves nobody waiting for it`() =
        racing {
            val socket = connect(bob)
            connect(alice)
            fetch = { error("no puzzle") }
            giveUp(alice)
            giveUp(bob)
            assertThat(socket.received().countsDown()).isEqualTo(true)

            test.advanceTimeBy(10_001)
            test.runCurrent()

            assertThat(socket.received().countsDown()).isEqualTo(false)
        }

    @Test
    fun `after a restart there is no countdown, and the host starts`() =
        racing {
            connect(alice)
            val socket = connect(bob)
            giveUp(alice)
            giveUp(bob)
            socket.received()

            val restarted = LobbyRooms(repo, repo, sessions, startRace, clock, test.backgroundScope)
            restarted.snapshotTo(lobbyId, socket)
            restarted.changed(lobbyId)
            assertThat(socket.received().map { it.nextStartAt() }).containsExactly(JsonNull, JsonNull)

            startRace.byHost(lobbyId, alice.sessionId, alice.userId, puzzle(), restarted.startTurn(lobbyId)) { restarted.racers(lobbyId) }
            assertThat(socket.received().map { it.type }).containsExactly("gameStarted", "raceState")
        }

    @Test
    fun `going back to the waiting room ends the countdown`() =
        racing {
            connect(alice)
            connect(bob)
            change { it.finishes(bob) }
            giveUp(alice)
            assertThat(rooms.race(lobbyId)?.nextStartAt).isEqualTo(clock.now().plusSeconds(10).toString())

            assertThat(
                ReturnToSalonUseCase(repo, clock)(lobbyId, alice.sessionId, alice.userId, puzzle()),
            ).isInstanceOf<UseCaseOutcome.Success<*>>()
            rooms.changed(lobbyId)

            assertThat(rooms.race(lobbyId)).isNull()
            test.advanceTimeBy(20_000)
            assertThat(repo.findById(lobbyId)!!.game).isNull()
        }
}
