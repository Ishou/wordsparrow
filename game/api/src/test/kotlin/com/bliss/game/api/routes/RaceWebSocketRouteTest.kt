package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import com.bliss.game.api.LobbyUseCases
import com.bliss.game.api.RaceSamples
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.api.SessionManager
import com.bliss.game.api.testRaces
import com.bliss.game.api.type
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.JoinLobbyUseCase
import com.bliss.game.application.usecases.LeaveLobbyUseCase
import com.bliss.game.application.usecases.RelinquishOwnershipUseCase
import com.bliss.game.application.usecases.RematchUseCase
import com.bliss.game.application.usecases.RenameSelfUseCase
import com.bliss.game.application.usecases.ReturnToSalonUseCase
import com.bliss.game.application.usecases.RotateLobbyCodeUseCase
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.application.usecases.SetGridConfigUseCase
import com.bliss.game.application.usecases.StartGameUseCase
import com.bliss.game.application.usecases.UpdateCellUseCase
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Player
import com.bliss.game.domain.Position
import com.bliss.game.domain.SessionId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.server.application.install
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID
import kotlin.time.Duration
import kotlin.time.Duration.Companion.milliseconds
import kotlin.time.Duration.Companion.minutes
import io.ktor.server.websocket.WebSockets as ServerWebSockets

/** A race from end to end over the frames of `asyncapi.yaml`, between two guests; Alice hosts. */
class RaceWebSocketRouteTest {
    private val alice = RaceSamples.alice.copy(userId = null)
    private val bob = RaceSamples.bob

    private class Connection(
        private val socket: DefaultClientWebSocketSession,
    ) {
        suspend fun send(json: String) = socket.send(json)

        suspend fun next(): JsonObject =
            withTimeout(5_000) { Json.parseToJsonElement((socket.incoming.receive() as Frame.Text).readText()).jsonObject }

        /** Reads up to the first frame of [type], and gives the types of those before it. */
        suspend fun until(type: String): Pair<JsonObject, List<String>> {
            val before = mutableListOf<String>()
            while (true) next().let { if (it.type == type) return it to before else before += it.type }
        }

        suspend fun frame(type: String) = until(type).first

        /** Waits until the server has done all it was asked over this connection, and drops what it sent. */
        suspend fun settle() {
            send("""{"type":"renameSelf","newPseudonym":""}""")
            frame("error")
        }

        suspend fun close() = socket.close()
    }

    private class Fixture(
        val http: HttpClient,
        val repo: InMemoryLobbyRepository,
    ) {
        suspend fun connect() = Connection(http.webSocketSession("/v1/lobbies/${lobbyId.value}/ws"))

        suspend fun join(player: Player): Connection =
            connect().also { connection ->
                connection.send(joining(player))
                connection.settle()
            }

        fun joining(
            player: Player,
            secret: String? =
                player.sessionId.value
                    .last()
                    .toString()
                    .repeat(64),
        ): String {
            val proof = secret?.let { ""","sessionSecret":"$it"""" }.orEmpty()
            val (session, name) = player.sessionId.value to player.pseudonym.value
            return """{"type":"joinLobby","sessionId":"$session","pseudonym":"$name","code":"A2B3C4"$proof}"""
        }
    }

    private object Fixed : Clock {
        override fun now(): Instant = at
    }

    private object NoShared : PuzzleProvider, WordValidator {
        override suspend fun fetch(
            width: Int,
            height: Int,
            ownerSessionId: SessionId,
        ): GamePuzzle = RaceSamples.puzzle(UUID.randomUUID())

        override suspend fun isWordCorrect(
            puzzleId: UUID,
            word: Map<Position, Letter>,
        ) = error("a race has its own")
    }

    private fun lobby(
        grace: Duration = 1.minutes,
        block: suspend Fixture.() -> Unit,
    ) = testApplication {
        val repo = InMemoryLobbyRepository()
        repo.save(RaceSamples.waiting(alice, bob).copy(ownerUserId = null))
        val clock = Fixed
        val sessions = SessionManager()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val useCases =
            LobbyUseCases(
                CreateLobbyUseCase(repo, clock),
                JoinLobbyUseCase(repo, clock),
                RenameSelfUseCase(repo, clock),
                SetGridConfigUseCase(repo, clock),
                StartGameUseCase(repo, NoShared, clock),
                UpdateCellUseCase(repo, clock, NoShared),
                LeaveLobbyUseCase(repo, clock),
                RotateLobbyCodeUseCase(repo, clock),
                RelinquishOwnershipUseCase(repo, clock),
                RematchUseCase(repo, NoShared, clock),
                ReturnToSalonUseCase(repo, clock),
            )
        application {
            install(ServerWebSockets)
            routing {
                lobbyWebSocketRoute(
                    sessions,
                    useCases,
                    repo,
                    SessionSecrets(InMemorySessionSecretRepository()),
                    testRaces(repo, sessions, scope, clock),
                    backgroundScope = scope,
                    reconnectGrace = grace,
                )
            }
        }
        try {
            Fixture(createClient { install(WebSockets) }, repo).block()
        } finally {
            scope.cancel()
        }
    }

    /** Alice and Bob in a race under way. */
    private fun racing(
        grace: Duration = 1.minutes,
        block: suspend Fixture.(Connection, Connection) -> Unit,
    ) = lobby(grace = grace) {
        repo.mutateRace(lobbyId) { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3)) }
        val alices = join(alice)
        val bobs = join(bob)
        alices.settle()
        block(alices, bobs)
    }

    private fun JsonObject.text(key: String) = (this[key] ?: error("no $key in $this")).jsonPrimitive.content

    private fun JsonObject.race() = (this["race"] ?: getValue("game").jsonObject.getValue("race")).jsonObject

    private fun JsonObject.of(
        player: Player,
        key: String,
    ) = race()
        .getValue("standings")
        .jsonArray
        .map { it.jsonObject }
        .single { it.text("playerId") == player.playerId.value }
        .text(key)

    private fun JsonObject.entries() = getValue("game").jsonObject.getValue("entries").jsonArray

    @Test
    fun `somebody who comes back finds their letters, once they have joined`() =
        racing { _, _ ->
            repo.mutateRace(lobbyId) { it.writes(bob) }
            val back = connect()
            assertThat(back.next().entries()).isEmpty()
            back.send(joining(bob))
            assertThat(back.frame("lobbyState").entries().map { it.jsonObject.text("letter") }).containsExactly("P", "A")
            assertThat(
                back
                    .frame("gameSolved")
                    .getValue("finalEntries")
                    .jsonArray.size,
            ).isEqualTo(2)
        }

    @Test
    fun `joining a race without proof is refused, and shows no letter`() =
        racing { _, _ ->
            val connection = connect()
            assertThat(connection.next().entries()).isEmpty()
            connection.send(joining(RaceSamples.carol, secret = null))
            assertThat(connection.next().text("errorType")).contains("session-secret-mismatch")
        }

    @Test
    fun `nobody learns where another looks`() =
        racing { alices, bobs ->
            bobs.send("""{"type":"cellFocus","row":0,"column":1,"direction":"across"}""")
            val focus = alices.frame("presenceUpdated")
            assertThat(focus.getValue("row")).isEqualTo(JsonNull)
            assertThat(focus.getValue("column")).isEqualTo(JsonNull)
            assertThat(focus.getValue("direction")).isEqualTo(JsonNull)
        }

    @Test
    fun `a new name is told in the standings`() =
        racing { alices, bobs ->
            bobs.send("""{"type":"renameSelf","newPseudonym":"Robert"}""")
            val (state, before) = alices.until("raceState")
            assertThat(before).containsExactly("playerRenamed")
            assertThat(state.of(bob, "pseudonym")).isEqualTo("Robert")
        }

    @Test
    fun `leaving is told at once, a lost connection after the grace`() {
        racing { alices, bobs ->
            bobs.send("""{"type":"leaveLobby"}""")
            val (state, before) = alices.until("raceState")
            assertThat(before).containsExactly("playerLeft")
            assertThat(
                state
                    .race()
                    .getValue("standings")
                    .jsonArray.size,
            ).isEqualTo(1)
        }
        racing(grace = 200.milliseconds) { alices, bobs ->
            bobs.close()
            assertThat(alices.frame("raceState").of(bob, "playing").toBoolean()).isFalse()
        }
    }
}
