package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isTrue
import com.bliss.game.api.LobbyUseCases
import com.bliss.game.api.RaceSamples
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.api.SessionManager
import com.bliss.game.api.WebSocketPresenceBroadcaster
import com.bliss.game.api.testRaces
import com.bliss.game.api.type
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.PuzzleFetchException
import com.bliss.game.application.ports.PuzzleProvider
import com.bliss.game.application.ports.WordValidator
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.JoinLobbyUseCase
import com.bliss.game.application.usecases.LeaveLobbyUseCase
import com.bliss.game.application.usecases.PresenceAggregator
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
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.Player
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.HttpClient
import io.ktor.client.plugins.websocket.DefaultClientWebSocketSession
import io.ktor.client.plugins.websocket.WebSockets
import io.ktor.client.plugins.websocket.webSocketSession
import io.ktor.client.request.cookie
import io.ktor.server.application.install
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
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
    private val carol = RaceSamples.carol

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

        suspend fun closed() = withTimeout(5_000) { socket.closeReason.await()?.knownReason }
    }

    private class Fixture(
        val http: HttpClient,
        val repo: InMemoryLobbyRepository,
        private val clock: Fixed,
        val sessions: SessionManager,
        val presence: PresenceAggregator,
    ) {
        /** In the first minute of a server, whoever joins makes it tell everybody. */
        fun afterTheFirstMinute() {
            clock.now = at.plusSeconds(61)
        }

        var nextGrid: () -> GamePuzzle = { RaceSamples.puzzle(UUID.randomUUID()) }

        suspend fun connect(signedIn: Boolean = false) =
            Connection(
                http.webSocketSession("/v1/lobbies/${lobbyId.value}/ws") {
                    if (signedIn) cookie("__Secure-ws_session", "bob")
                },
            )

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

        suspend fun puzzle() =
            repo
                .findById(lobbyId)!!
                .game!!
                .puzzle.id
    }

    private companion object {
        val ACCOUNT = WhoAmI(UserId("33333333-3333-3333-3333-333333333333"), Pseudonym("Robert"))

        val ACCOUNT_COOKIE =
            object : CookieVerifier {
                override suspend fun verify(rawCookieValue: String?) = ACCOUNT.takeIf { rawCookieValue == "bob" }

                override suspend fun verifyFresh(rawCookieValue: String?) = verify(rawCookieValue)
            }
    }

    private class Fixed : Clock {
        @Volatile var now: Instant = at

        override fun now(): Instant = now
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
        mode: LobbyMode = LobbyMode.RACE,
        grace: Duration = 1.minutes,
        withPresence: Boolean = false,
        block: suspend Fixture.() -> Unit,
    ) = testApplication {
        val repo = InMemoryLobbyRepository()
        repo.save(RaceSamples.waiting(alice, bob).copy(ownerUserId = null, mode = mode))
        val clock = Fixed()
        val sessions = SessionManager()
        val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
        val presence = PresenceAggregator(clock, WebSocketPresenceBroadcaster(sessions))
        lateinit var fixture: Fixture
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
                    testRaces(repo, sessions, scope, clock) { fixture.nextGrid() },
                    InMemoryLobbyWriteCoordinator(),
                    presence.takeIf { withPresence },
                    backgroundScope = scope,
                    reconnectGrace = grace,
                    cookieVerifier = ACCOUNT_COOKIE,
                )
            }
        }
        try {
            fixture = Fixture(createClient { install(WebSockets) }, repo, clock, sessions, presence)
            fixture.block()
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

    private fun JsonObject.seats() =
        getValue("players").jsonArray.map { it.jsonObject }.associate {
            it.text("playerId") to
                it.text("sessionId")
        }

    private fun JsonObject.entries() = getValue("game").jsonObject.getValue("entries").jsonArray

    private suspend fun Connection.writes(
        letters: String,
        puzzleId: UUID? = null,
    ) = letters.forEachIndexed { i, letter ->
        send("""{"type":"cellUpdate","row":0,"column":${i + 1},"letter":"$letter"${puzzleId?.let { ""","puzzleId":"$it"""" }.orEmpty()}}""")
    }

    @Test
    fun `the host chooses the mode, and everybody sees it`() =
        lobby(LobbyMode.TOGETHER) {
            val alices = join(alice)
            val bobs = join(bob)
            bobs.send("""{"type":"setMode","mode":"RACE"}""")
            assertThat(bobs.frame("error").text("errorType")).contains("not-owner")
            alices.send("""{"type":"setMode","mode":"RELAY"}""")
            assertThat(alices.frame("error").text("status")).isEqualTo("400")

            alices.send("""{"type":"setMode","mode":"RACE"}""")

            for (connection in listOf(alices, bobs)) assertThat(connection.frame("lobbyState").text("mode")).isEqualTo("RACE")
        }

    private fun removing(player: String) = """{"type":"removePlayer","playerId":"$player"}"""

    @Test
    fun `somebody removed is out on every connection, and only the new code lets them in again`() =
        lobby(LobbyMode.TOGETHER) {
            val alices = listOf(join(alice), join(alice))
            val bobs = listOf(join(bob), join(bob))
            (alices + bobs).forEach { it.settle() }
            alices.first().send(removing(bob.playerId.value))

            for (connection in bobs) {
                assertThat(connection.next().type).isEqualTo("seatGone")
                assertThat(connection.next().text("errorType")).contains("wrong-code")
                assertThat(connection.closed()).isEqualTo(CloseReason.Codes.NORMAL)
            }
            val code = repo.findById(lobbyId)!!.code.value
            assertThat(code).isNotEqualTo("A2B3C4")
            for (connection in alices) assertThat(connection.frame("lobbyState").text("code")).isEqualTo(code)

            val back = connect()
            assertThat("code" in back.next()).isFalse()
            for (old in listOf(joining(bob), joining(bob).replace(""","code":"A2B3C4"""", ""))) {
                back.send(old)
                assertThat(back.next().text("errorType")).contains("wrong-code")
            }
            back.send(joining(bob).replace("A2B3C4", code))
            assertThat(back.frame("lobbyState").text("code")).isEqualTo(code)
        }

    @Test
    fun `nobody but the host removes, not even themselves, and the name must be a player's`() =
        lobby {
            val (alices, bobs) = join(alice) to join(bob)
            val before = repo.findById(lobbyId)
            for ((connection, player, refusal) in listOf(
                Triple(bobs, alice.playerId.value, "not-owner"),
                Triple(alices, alice.playerId.value, "invalid-state"),
                Triple(alices, "bob", "/protocol"),
                Triple(connect().also { it.next() }, bob.playerId.value, "/protocol"),
            )) {
                connection.send(removing(player))
                assertThat(connection.frame("error").text("errorType")).contains(refusal)
            }
            assertThat(repo.findById(lobbyId)).isEqualTo(before)
        }

    @Test
    fun `a player who leaves while they are removed is gone once`() =
        racing { alices, bobs ->
            bobs.send("""{"type":"leaveLobby"}""")
            alices.send(removing(bob.playerId.value))
            alices.settle()
            assertThat(repo.findRace(lobbyId)!!.grids.keys).isEqualTo(setOf(alice.playerId))
            assertThat(repo.findById(lobbyId)!!.code.value).isNotEqualTo("A2B3C4")
        }

    @Test
    fun `the host starts the race for everybody`() =
        lobby {
            val alices = join(alice)
            alices.send("""{"type":"startGame"}""")
            assertThat(alices.frame("error").text("errorType")).contains("invalid-state")
            val bobs = join(bob)
            bobs.send("""{"type":"startGame"}""")
            assertThat(bobs.frame("error").text("errorType")).contains("not-owner")

            alices.send("""{"type":"startGame"}""")

            for (connection in listOf(alices, bobs)) {
                assertThat(connection.frame("gameStarted").text("startedAt")).isEqualTo(at.plusSeconds(3).toString())
                assertThat(connection.next().of(bob, "playing").toBoolean()).isTrue()
            }
        }

    @Test
    fun `a start without a grid is refused, and the host may try again`() =
        lobby {
            val alices = join(alice)
            join(bob)
            val before = repo.findById(lobbyId)
            val grid = nextGrid
            nextGrid = { throw PuzzleFetchException("no puzzle") }
            alices.send("""{"type":"startGame"}""")
            assertThat(alices.frame("error").text("status")).isEqualTo("503")
            assertThat(repo.findById(lobbyId)).isEqualTo(before)

            nextGrid = grid
            alices.send("""{"type":"startGame"}""")
            val first =
                alices
                    .frame("gameStarted")
                    .getValue("puzzle")
                    .jsonObject
                    .text("id")

            nextGrid = { throw PuzzleFetchException("no puzzle") }
            alices.send("""{"type":"rematch","puzzleId":"$first"}""")
            assertThat(alices.frame("error").text("status")).isEqualTo("503")
            assertThat(puzzle().toString()).isEqualTo(first)
        }

    @Test
    fun `everybody plays their own grid and sees where the others are`() =
        racing { alices, bobs ->
            bobs.writes("PA", puzzle())

            val (won, before) = bobs.until("gameSolved")
            assertThat(before).containsExactly("cellUpdated", "cellUpdated", "wordLocked")
            assertThat(won.getValue("finalEntries").jsonArray.size).isEqualTo(2)
            assertThat(bobs.next().type).isEqualTo("raceState")
            val state = alices.next()
            assertThat(state.type).isEqualTo("raceState")
            assertThat(state.of(bob, "rank")).isEqualTo("1")
        }

    @Test
    fun `moving the cursor tells the others nothing in a race`() =
        racing { alices, bobs ->
            bobs.send("""{"type":"cellFocus","row":0,"column":1,"direction":"across"}""")
            bobs.settle()

            alices.send("""{"type":"renameSelf","newPseudonym":""}""")
            assertThat(alices.until("error").second).isEmpty()
        }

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
    fun `a guest who comes back signed in takes their seat and their grid along`() =
        racing { alices, bobs ->
            bobs.writes("A")
            bobs.settle()
            bobs.close()

            val back = connect(signedIn = true)
            back.send(joining(bob))
            back.settle()

            val race = repo.findRace(lobbyId)!!
            val seat = bob.copy(userId = ACCOUNT.userId, pseudonym = ACCOUNT.displayName)
            assertThat(race.lobby.players[seat.playerId]).isEqualTo(seat)
            assertThat(race.lobby.players.keys).isEqualTo(setOf(alice.playerId, seat.playerId))
            assertThat(
                race.grids
                    .getValue(seat.playerId)
                    .entries.size,
            ).isEqualTo(1)
            assertThat(alices.frame("raceState")).isNotNull()
        }

    @Test
    fun `the others are told whose seat a guest's has become`() =
        lobby(LobbyMode.TOGETHER) {
            val elsewhere =
                RaceSamples
                    .waiting(
                        alice,
                        bob,
                    ).copy(id = LobbyId.generate(), code = LobbyCode.generate(), mode = LobbyMode.TOGETHER)
            repo.save(elsewhere)
            val alices = join(alice)
            afterTheFirstMinute()

            val back = connect(signedIn = true)
            back.send(joining(bob))
            back.settle()

            val seats = alices.frame("lobbyState").seats()
            assertThat(
                seats,
            ).isEqualTo(listOf(alice, bob.copy(userId = ACCOUNT.userId)).associate { it.playerId.value to it.sessionId.value })
            assertThat(repo.findById(elsewhere.id)).isEqualTo(elsewhere)
        }

    @Test
    fun `the others are told when a guest joins from the device of an account's seat`() =
        lobby(LobbyMode.TOGETHER) {
            val seat = bob.copy(userId = ACCOUNT.userId)
            repo.save(RaceSamples.waiting(alice, seat).copy(ownerUserId = null, ownerSessionId = seat.sessionId, mode = LobbyMode.TOGETHER))
            val alices = join(alice)
            afterTheFirstMinute()

            join(bob)

            val (state, before) = alices.until("lobbyState")
            assertThat(before).containsExactly("playerJoined")
            val seats = state.seats()
            assertThat(seats[bob.playerId.value]).isEqualTo(bob.sessionId.value)
            assertThat(seats.getValue(seat.playerId.value)).isNotEqualTo(bob.sessionId.value)
            // The account had hosted last, and the page offers the game again only on this frame.
            assertThat(alices.frame("ownershipChanged")["newOwnerSessionId"]).isEqualTo(JsonNull)
        }

    @Test
    fun `a deleted account is refused like somebody without a seat, and leaves the guest seat of its browser`() =
        racing { _, _ ->
            repo.refuseAccount(ACCOUNT.userId, at)
            val before = repo.findRace(lobbyId)!!.lobby.players

            val back = connect(signedIn = true)
            back.send(joining(bob))

            assertThat(back.frame("error").text("errorType")).isEqualTo("https://bliss.example/errors/wrong-code")
            assertThat(repo.findRace(lobbyId)!!.lobby.players).isEqualTo(before)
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
    fun `the host ends a race by naming it, and the countdown begins when all give up`() =
        racing { alices, bobs ->
            val first = puzzle()
            for (frame in listOf("rematch", "returnToSalon")) {
                alices.send("""{"type":"$frame"}""")
                assertThat(alices.next().text("errorType")).contains("invalid-state")
                alices.send("""{"type":"$frame","puzzleId":"x"}""")
                assertThat(alices.next().text("status")).isEqualTo("400")
            }
            bobs.send("""{"type":"giveUp","puzzleId":"$first"}""")
            assertThat(alices.frame("raceState").of(bob, "gaveUp").toBoolean()).isTrue()
            alices.send("""{"type":"giveUp","puzzleId":"$first"}""")
            assertThat(alices.frame("raceState").race().getValue("nextStartAt")).isNotEqualTo(JsonNull)

            alices.send("""{"type":"rematch","puzzleId":"$first"}""")
            alices.frame("gameStarted")
            assertThat(alices.next().of(bob, "playing").toBoolean()).isTrue()
            assertThat(puzzle()).isNotEqualTo(first)

            alices.send("""{"type":"returnToSalon","puzzleId":"${puzzle()}"}""")
            assertThat(alices.frame("lobbyState").text("state")).isEqualTo("WAITING")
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

    private fun withoutCode(join: String) = join.replace(""","code":"A2B3C4"""", "")

    private suspend fun Connection.isDismissed() {
        frame("seatGone")
        assertThat(next().text("errorType")).contains("wrong-code")
        assertThat(closed()).isEqualTo(CloseReason.Codes.NORMAL)
    }

    @Test
    fun `a guest's tab whose seat has gone to another device of the account comes back without a code`() =
        lobby(LobbyMode.TOGETHER) {
            val tab = join(bob)
            InMemoryLobbyWriteCoordinator().withUserLock(ACCOUNT.userId) {
                repo.rebindAnonSeats(it, bob.sessionId, ACCOUNT.userId, ACCOUNT.displayName, null)
            }
            tab.settle()
            val second = connect(signedIn = true)
            second.send(withoutCode(joining(carol)))
            second.settle()
            tab.isDismissed()

            val back = connect(signedIn = true)
            back.send(withoutCode(joining(bob)))
            assertThat("code" in back.next()).isFalse()
            assertThat(back.frame("lobbyState").text("code")).isEqualTo("A2B3C4")
            second.settle()
            assertThat(repo.findById(lobbyId)!!.players.keys).isEqualTo(setOf(alice.playerId, PlayerId(ACCOUNT.userId.value)))
        }

    @Test
    fun `a guest's tab comes back by itself under the account signed in elsewhere, once, and the race can start`() =
        lobby {
            val tab = join(bob)
            InMemoryLobbyWriteCoordinator().withUserLock(ACCOUNT.userId) {
                repo.rebindAnonSeats(it, bob.sessionId, ACCOUNT.userId, ACCOUNT.displayName, null)
            }
            tab.settle()
            val alices = join(alice)
            tab.isDismissed()

            val back = connect(signedIn = true)
            back.send(withoutCode(joining(bob)))
            back.settle()
            alices.send("""{"type":"rotateCode"}""")
            assertThat(back.next().type).isEqualTo("lobbyState")

            alices.send("""{"type":"startGame"}""")
            assertThat(back.until("raceState").second).containsExactly("gameStarted")
        }

    @Test
    fun `the device still signed in needs the code once the account signs out where it joined last`() =
        lobby(LobbyMode.TOGETHER) {
            repo.mutate(lobbyId) { it.copy(players = it.players - bob.playerId) }
            val devices = listOf(connect(signedIn = true), connect(signedIn = true))
            for ((connection, device) in devices zip listOf(bob, carol)) {
                connection.send(joining(device))
                connection.settle()
            }
            InMemoryLobbyWriteCoordinator().withUserLock(ACCOUNT.userId) {
                repo.unbindUserSeats(it, ACCOUNT.userId, carol.pseudonym)
            }
            join(alice)
            devices.first().isDismissed()

            val back = connect(signedIn = true)
            back.send(withoutCode(joining(bob)))
            assertThat(back.frame("error").text("errorType")).contains("wrong-code")
            assertThat(repo.findById(lobbyId)!!.players.keys).isEqualTo(setOf(alice.playerId, carol.playerId))
        }

    @Test
    fun `what a connection sends after the goodbye is dropped, and the others do not hear that it is lost`() =
        lobby(LobbyMode.TOGETHER, withPresence = true) {
            val focus = """{"type":"cellFocus","row":0,"column":1,"direction":"across"}"""
            val (alices, bobs) = join(alice) to join(bob)
            bobs.send(focus)
            bobs.settle()
            alices.settle()
            val dismissed =
                sessions
                    .joined(lobbyId)
                    .filterValues { it.playerId == bob.playerId }
                    .keys
                    .single()
            sessions.unregister(lobbyId, dismissed)

            bobs.send(focus)
            bobs.close()
            withTimeout(5_000) { while (presence.trackedSessionCount() > 0) delay(10) }
            assertThat(sessions.getPresence(lobbyId).keys).isEqualTo(setOf(alice.sessionId.value))
            alices.send("""{"type":"renameSelf","newPseudonym":""}""")
            assertThat(alices.until("error").second).isEmpty()
        }
}
