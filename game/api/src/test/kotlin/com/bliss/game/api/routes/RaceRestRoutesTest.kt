package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import com.bliss.game.api.REST_JSON
import com.bliss.game.api.RaceSamples
import com.bliss.game.api.RaceSamples.alice
import com.bliss.game.api.RaceSamples.at
import com.bliss.game.api.RaceSamples.bob
import com.bliss.game.api.RaceSamples.carol
import com.bliss.game.api.RaceSamples.finishes
import com.bliss.game.api.RaceSamples.lobbyId
import com.bliss.game.api.RaceSamples.puzzleId
import com.bliss.game.api.RaceSamples.writes
import com.bliss.game.api.RecordingSocket
import com.bliss.game.api.SessionManager
import com.bliss.game.api.SystemClock
import com.bliss.game.api.WebSocketLobbyRosterBroadcaster
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.testRaces
import com.bliss.game.api.type
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.usecases.ClaimLobbyOwnershipUseCase
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.EraseSessionUseCase
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.LeaveAsGuestUseCase
import com.bliss.game.application.usecases.LeaveLobbyUseCase
import com.bliss.game.application.usecases.LeaveMembershipUseCase
import com.bliss.game.application.usecases.ListLobbiesForSession
import com.bliss.game.application.usecases.RelinquishOwnershipByUserUseCase
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.Player
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.Race
import com.bliss.game.domain.accountDeleted
import com.bliss.game.infrastructure.InMemoryFriendGroupRepository
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.HttpClient
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.cookie
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test

/** What the REST routes and the account events do to a race in progress. */
class RaceRestRoutesTest {
    private class Fixture(
        val http: HttpClient,
    ) {
        val repo = InMemoryLobbyRepository()
        val sessions = SessionManager()
        val rooms = testRaces(repo, sessions).rooms

        fun connect(player: Player) =
            RecordingSocket().also { socket ->
                sessions.register(lobbyId, socket)
                player.userId?.let { sessions.bindUserId(lobbyId, socket, it) }
                sessions.bindSession(lobbyId, socket, player.sessionId.value, proved = true)
            }

        suspend fun change(rule: (Race) -> Race) = repo.mutateRace(lobbyId, rule)!!
    }

    private fun racing(
        vararg players: Player = arrayOf(alice, bob, carol),
        block: suspend Fixture.() -> Unit,
    ) = testApplication {
        val whoAmI = WhoAmI(alice.userId!!, alice.pseudonym)
        val cookies =
            object : CookieVerifier {
                override suspend fun verify(rawCookieValue: String?) = whoAmI.takeIf { rawCookieValue == "alice" }

                override suspend fun verifyFresh(rawCookieValue: String?) = whoAmI.takeIf { rawCookieValue == "alice" }
            }
        val fixture = Fixture(client)
        val repo = fixture.repo
        val coordinator = InMemoryLobbyWriteCoordinator()
        val secrets = SessionSecrets(InMemorySessionSecretRepository())
        val groups = FriendGroupUseCases(InMemoryFriendGroupRepository(), SystemClock)
        application {
            install(ContentNegotiation) { json(REST_JSON) }
            routing {
                val relinquish = RelinquishOwnershipByUserUseCase(repo, SystemClock)
                lobbies(
                    CreateLobbyUseCase(repo, SystemClock),
                    ClaimLobbyOwnershipUseCase(repo, SystemClock),
                    relinquish,
                    LeaveMembershipUseCase(repo, LeaveLobbyUseCase(repo, SystemClock), relinquish),
                    repo,
                    fixture.sessions,
                    cookies,
                    coordinator,
                    fixture.rooms,
                )
                sessions(
                    ListLobbiesForSession(repo, repo),
                    LeaveAsGuestUseCase(repo, SystemClock),
                    EraseSessionUseCase(repo),
                    cookies,
                    secrets,
                    groups,
                    fixture.rooms,
                )
                lobbyRebind(cookies, repo, coordinator, secrets, groups, fixture.rooms)
            }
        }
        repo.save(RaceSamples.waiting(*players))
        fixture.change { it.start(RaceSamples.puzzle(), it.lobby.players.keys, at.minusSeconds(3))!! }
        fixture.block()
    }

    private fun HttpRequestBuilder.asAlice() = cookie(CookieNames.SESSION, "alice")

    private fun JsonObject.standings() =
        getValue("race")
            .jsonObject
            .getValue("standings")
            .jsonArray
            .map { it.jsonObject }

    private fun JsonObject.nextStartAt() = getValue("race").jsonObject.getValue("nextStartAt")

    private fun JsonObject.names() = standings().map { it.getValue("pseudonym").jsonPrimitive.content }

    @Test
    fun `reading a lobby over HTTP shows the race and no letter`() =
        racing {
            change { it.writes(alice).finishes(bob) }
            for (path in listOf(lobbyId.value, "by-code/A2B3C4")) {
                val body = Json.parseToJsonElement(http.get("/v1/lobbies/$path").bodyAsText()).jsonObject

                assertThat(body.getValue("mode").jsonPrimitive.content).isEqualTo("RACE")
                val game = body.getValue("game").jsonObject
                assertThat(game.getValue("entries").jsonArray).isEmpty()
                assertThat(game.getValue("lockedPositions").jsonArray).isEmpty()
                assertThat(game.names()).containsExactly("Alice", "Bob", "Carol")
            }
        }

    @Test
    fun `leaving from a list is a departure, which may begin the countdown`() =
        racing {
            repo.mutate(lobbyId) { it.copy(ownerSessionId = bob.sessionId, ownerUserId = null) }
            val socket = connect(bob)
            connect(carol)
            connect(alice)
            rooms.changed(lobbyId)
            socket.received()
            change { it.finishes(bob).giveUp(carol.playerId, it.puzzleId(), at)!! }

            http.delete("/v1/lobbies/${lobbyId.value}/membership") { asAlice() }

            val frames = socket.received()
            assertThat(frames.map { it.type }).containsExactly("playerLeft", "raceState")
            assertThat(frames.last().names()).containsExactly("Bob", "Carol")
            assertThat(frames.last().nextStartAt()).isNotEqualTo(JsonNull)
        }

    @Test
    fun `a guest who leaves from a list is told to the others, once, and so is a host`() =
        racing {
            repo.mutate(lobbyId) { it.copy(ownerSessionId = bob.sessionId, ownerUserId = null) }
            val socket = connect(alice)
            connect(bob)
            connect(carol)

            suspend fun leave(player: Player) = repeat(2) { http.delete("/v1/sessions/${player.sessionId.value}/lobbies/${lobbyId.value}") }

            leave(carol)
            val frames = socket.received()
            assertThat(frames.map { it.type }).containsExactly("playerLeft", "raceState")
            assertThat(frames.last().names()).containsExactly("Alice", "Bob")

            leave(bob)
            assertThat(socket.received().map { it.type }).containsExactly("playerLeft", "ownershipChanged", "raceState")
        }

    @Test
    fun `giving the lobby up and taking it back are told in the standings`() =
        racing {
            val socket = connect(bob)
            http.delete("/v1/lobbies/${lobbyId.value}/ownership") { asAlice() }
            repo.mutate(lobbyId) { it.copy(players = it.players + (alice.playerId to alice)) }
            http.post("/v1/lobbies/${lobbyId.value}/ownership") { asAlice() }

            assertThat(socket.received().map { it.type })
                .containsExactly("ownershipChanged", "raceState", "ownershipChanged", "raceState")
        }

    @Test
    fun `signing in and out are told in the standings`() =
        racing(bob, carol) {
            val socket = connect(carol)

            http.post("/v1/lobbies/players/rebind") {
                asAlice()
                contentType(ContentType.Application.Json)
                setBody("""{"anonSessionId":"${bob.sessionId.value}"}""")
            }
            val told = socket.received()
            assertThat(told.map { it.type }).containsExactly("lobbyState", "raceState")
            assertThat(told.last().names()).containsExactly("Alice", "Carol")

            http.post("/v1/lobbies/players/unbind") {
                asAlice()
                contentType(ContentType.Application.Json)
                setBody("""{"anonPseudonym":"Joueur 1234"}""")
            }
            assertThat(socket.received().single().type).isEqualTo("raceState")
        }

    @Test
    fun `erasing a session is a departure, even of somebody who had left`() =
        racing {
            val socket = connect(alice)
            connect(carol)
            change { it.finishes(bob).giveUp(alice.playerId, it.puzzleId(), at)!! }
            LeaveLobbyUseCase(repo, SystemClock)(lobbyId, bob.sessionId, bob.playerId)
            rooms.snapshot(lobbyId)
            socket.received()

            http.delete("/v1/sessions/${carol.sessionId.value}")
            val afterCarol = socket.received().single()
            assertThat(afterCarol.names()).containsExactly("Alice", "Bob")

            http.delete("/v1/sessions/${bob.sessionId.value}")
            assertThat(socket.received().single().names()).containsExactly("Alice")

            http.delete("/v1/sessions/${bob.sessionId.value}")
            assertThat(socket.received()).isEmpty()
        }

    @Test
    fun `the erasure of the last one who played begins the countdown`() =
        racing {
            val socket = connect(alice)
            connect(bob)
            connect(carol)
            change { race -> listOf(alice, bob).fold(race) { it, player -> it.giveUp(player.playerId, it.puzzleId(), at)!! } }
            rooms.snapshot(lobbyId)
            rooms.changed(lobbyId)
            socket.received()

            http.delete("/v1/sessions/${carol.sessionId.value}")

            assertThat(socket.received().single().nextStartAt()).isNotEqualTo(JsonNull)
        }

    @Test
    fun `a new account name sends the lobby then the standings`() =
        racing {
            val socket = connect(alice)

            WebSocketLobbyRosterBroadcaster(rooms).notifyRosterChanged(lobbyId)

            assertThat(socket.received().map { it.type }).containsExactly("lobbyState", "raceState")
        }

    @Test
    fun `once the account that owned the game is deleted, the others hear that it has no host`() =
        racing {
            repo.mutate(lobbyId) { it.copy(ownerSessionId = alice.sessionId, ownerUserId = alice.userId) }
            val socket = connect(bob)
            val roster = WebSocketLobbyRosterBroadcaster(rooms)

            roster.notifyRosterChanged(lobbyId)
            assertThat(socket.received().map { it.type }).containsExactly("lobbyState", "raceState")

            repo.mutateRace(lobbyId) { it.accountDeleted(alice.userId!!, Pseudonym("Parti"), at) }
            roster.notifyRosterChanged(lobbyId)
            assertThat(socket.received().map { it.type }).containsExactly("lobbyState", "ownershipChanged", "raceState")
        }
}
