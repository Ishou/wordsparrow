package com.bliss.game.api

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.Race
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.launch
import kotlinx.coroutines.test.TestScope
import kotlinx.coroutines.test.runCurrent
import kotlinx.coroutines.test.runTest
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import kotlin.time.Duration.Companion.seconds

@OptIn(ExperimentalCoroutinesApi::class)
class LobbyRoomsTest {
    private class Fixture(
        val test: TestScope,
    ) {
        val repo = InMemoryLobbyRepository()
        val sessions = SessionManager()
        val rooms = LobbyRooms(repo, repo, sessions)

        fun connect(
            player: Player?,
            proved: Boolean = true,
        ) = RecordingSocket().also { socket ->
            sessions.register(lobbyId, socket)
            player?.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
            player?.let { sessions.bindSession(lobbyId, socket, it.sessionId.value, proved) }
        }

        suspend fun change(rule: (Race) -> Race) = repo.mutateRace(lobbyId, rule)!!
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
}
