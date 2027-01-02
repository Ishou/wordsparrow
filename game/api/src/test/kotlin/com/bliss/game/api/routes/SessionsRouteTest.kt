package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.startsWith
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.DeleteSessionResponseDto
import com.bliss.game.api.dto.LobbySummaryDto
import com.bliss.game.api.dto.LobbySummaryPlayerDto
import com.bliss.game.api.testRaces
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.SessionSecretRepository
import com.bliss.game.application.usecases.EraseSessionUseCase
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.GroupOutcome
import com.bliss.game.application.usecases.LeaveAsGuestUseCase
import com.bliss.game.application.usecases.ListLobbiesForSession
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.GamePuzzle
import com.bliss.game.domain.GameSession
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyLifecycleState
import com.bliss.game.domain.LobbyTitle
import com.bliss.game.domain.Player
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.SessionSecret
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryFriendGroupRepository
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.cookie
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.response.respond
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation as ServerContentNegotiation

/**
 * Wire-path tests for `/v1/sessions/{sessionId}/lobbies` via Ktor
 * testApplication. Mirrors LobbiesRouteTest style. ASCII-only test names.
 */
class SessionsRouteTest {
    private val sessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
    private val otherSessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c"
    private val baseInstant: Instant = Instant.parse("2026-01-01T00:00:00Z")
    private val account = UserId("11111111-1111-1111-1111-111111111111")

    @Test
    fun `GET returns 200 with two lobby summaries when the session has two lobbies`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = SessionId(sessionId)
            val titled =
                lobby(
                    id = LobbyId.generate(),
                    owner = owner,
                    title = LobbyTitle("Friday night puzzle"),
                    lastActivityAt = baseInstant.plusSeconds(100),
                )
            val untitled =
                lobby(
                    id = LobbyId.generate(),
                    owner = owner,
                    title = null,
                    lastActivityAt = baseInstant.plusSeconds(50),
                )
            repo.save(titled)
            repo.save(untitled)
            setupApp(repo)
            val client = jsonClient()

            val response = client.get("/v1/sessions/$sessionId/lobbies")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/json")
            val body = response.bodyAsText()
            val summaries = JSON.decodeFromString<List<LobbySummaryDto>>(body)
            assertThat(summaries).hasSize(2)
            // ordered by lastActivityAt descending
            assertThat(summaries[0].id).isEqualTo(titled.id.value)
            assertThat(summaries[0].title).isNotNull()
            assertThat(summaries[0].title!!).isEqualTo("Friday night puzzle")
            assertThat(summaries[1].id).isEqualTo(untitled.id.value)
            assertThat(summaries[1].title).isEqualTo(null)
        }

    @Test
    fun `GET returns 200 with empty array when the session has no lobbies`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            setupApp(repo)
            val client = jsonClient()

            val response = client.get("/v1/sessions/$sessionId/lobbies")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = response.bodyAsText()
            val summaries = JSON.decodeFromString<List<LobbySummaryDto>>(body)
            assertThat(summaries).hasSize(0)
            assertThat(body).contains("[]")
        }

    @Test
    fun `erasing a session takes it out of its groups`() =
        testApplication {
            val groups = FriendGroupUseCases(InMemoryFriendGroupRepository(), clock)
            val guest = GroupPlayer.Guest(SessionId(sessionId))
            val store = InMemorySessionSecretRepository()
            val asDatabase =
                object : SessionSecretRepository by store {
                    override suspend fun forget(sessionId: SessionId) {
                        check(groups.list(guest).isEmpty()) { "a group still relies on this secret" }
                        store.forget(sessionId)
                    }
                }
            val group = (groups.create(GroupPlayer.Account(account), Pseudonym("Anne"), GroupName.of("Nous")) as GroupOutcome.Done).value
            groups.join(guest, Pseudonym("Bob"), group.code)
            val secrets = SessionSecrets(asDatabase).also { it.acceptsAndRemembers(guest.sessionId, SessionSecret("a".repeat(64))) }
            setupApp(InMemoryLobbyRepository(), secrets = secrets, groups = groups)

            val response = client.delete("/v1/sessions/$sessionId") { header("X-Session-Secret", "a".repeat(64)) }

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)

            assertThat(groups.list(guest)).isEqualTo(emptyList())
            assertThat(store.knows(guest.sessionId)).isEqualTo(false)
            assertThat(groups.list(GroupPlayer.Account(account)).single().members).hasSize(1)
        }

    @Test
    fun `listing, erasing and leaving refuse the reserved session id`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val seeded = lobby(LobbyId.generate(), SessionId(sessionId))
            repo.save(seeded)
            setupApp(repo)
            val reserved = SessionId.ANON.value

            for (secret in listOf(null, "a".repeat(64))) {
                val list = client.get("/v1/sessions/$reserved/lobbies") { secret?.let { header("X-Session-Secret", it) } }
                val erasure = client.delete("/v1/sessions/$reserved") { secret?.let { header("X-Session-Secret", it) } }
                val leave =
                    client.delete("/v1/sessions/$reserved/lobbies/${seeded.id.value}") { secret?.let { header("X-Session-Secret", it) } }

                for (response in listOf(list, erasure, leave)) {
                    assertThat(response.status).isEqualTo(HttpStatusCode.Forbidden)
                    assertThat(response.bodyAsText()).contains("session-secret-mismatch")
                }
            }
            assertThat(repo.findById(seeded.id)).isEqualTo(seeded)
        }

    @Test
    fun `GET with an invalid sessionId returns 400 with RFC 7807 problem json`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            setupApp(repo)

            val response = client.get("/v1/sessions/not-a-uuid/lobbies")

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            val body = response.bodyAsText()
            assertThat(body).contains("\"status\":400")
            assertThat(body).contains("https://bliss.example/errors/invalid-session-id")
        }

    @Test
    fun `DELETE returns 200 with all-zero counts when the session has no lobbies`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            setupApp(repo)
            val client = jsonClient()

            val response = client.delete("/v1/sessions/$sessionId")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<DeleteSessionResponseDto>(response.bodyAsText())
            assertThat(body.deletedLobbies).isEqualTo(0)
            assertThat(body.transferredLobbies).isEqualTo(0)
            assertThat(body.removedPlayerships).isEqualTo(0)
            assertThat(body.anonymisedEntries).isEqualTo(0)
        }

    @Test
    fun `DELETE returns 200 with deletedLobbies count when the session was a sole-owner`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = SessionId(sessionId)
            repo.save(lobby(id = LobbyId.generate(), owner = owner))
            setupApp(repo)
            val client = jsonClient()

            val response = client.delete("/v1/sessions/$sessionId")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<DeleteSessionResponseDto>(response.bodyAsText())
            assertThat(body.deletedLobbies).isEqualTo(1)
            assertThat(body.transferredLobbies).isEqualTo(0)
            assertThat(body.removedPlayerships).isEqualTo(0)
        }

    @Test
    fun `DELETE is idempotent - second call returns all-zero counts`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = SessionId(sessionId)
            repo.save(lobby(id = LobbyId.generate(), owner = owner))
            setupApp(repo)
            val client = jsonClient()

            val first = client.delete("/v1/sessions/$sessionId")
            assertThat(first.status).isEqualTo(HttpStatusCode.OK)

            val second = client.delete("/v1/sessions/$sessionId")

            assertThat(second.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<DeleteSessionResponseDto>(second.bodyAsText())
            assertThat(body.deletedLobbies).isEqualTo(0)
            assertThat(body.transferredLobbies).isEqualTo(0)
            assertThat(body.removedPlayerships).isEqualTo(0)
            assertThat(body.anonymisedEntries).isEqualTo(0)
        }

    @Test
    fun `DELETE with an invalid sessionId returns 400 with RFC 7807 problem json`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            setupApp(repo)

            val response = client.delete("/v1/sessions/not-a-uuid")

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            val body = response.bodyAsText()
            assertThat(body).contains("\"status\":400")
            assertThat(body).contains("https://bliss.example/errors/invalid-session-id")
        }

    // ADR-0039 amendment 2026-05-12: WAITING lobbies are "salons d'attente",
    // not "parties", and must not appear in the "Mes parties" listing.
    @Test
    fun `GET excludes WAITING lobbies and returns only IN_PROGRESS or COMPLETED`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = SessionId(sessionId)
            val waiting =
                lobby(
                    id = LobbyId.generate(),
                    owner = owner,
                    state = LobbyLifecycleState.WAITING,
                    lastActivityAt = baseInstant.plusSeconds(10),
                )
            val inProgress =
                lobby(
                    id = LobbyId.generate(),
                    owner = owner,
                    state = LobbyLifecycleState.IN_PROGRESS,
                    lastActivityAt = baseInstant.plusSeconds(20),
                )
            repo.save(waiting)
            repo.save(inProgress)
            setupApp(repo)
            val client = jsonClient()

            val response = client.get("/v1/sessions/$sessionId/lobbies")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val summaries = JSON.decodeFromString<List<LobbySummaryDto>>(response.bodyAsText())
            assertThat(summaries).hasSize(1)
            assertThat(summaries[0].id).isEqualTo(inProgress.id.value)
        }

    @Test
    fun `GET names the players and the owner without exposing any session id`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val guest = Player(SessionId(otherSessionId), Pseudonym("Bob"), baseInstant.plusSeconds(1), seat = 3)
            val mine = lobby(id = LobbyId.generate(), owner = SessionId(sessionId))
            repo.save(mine.copy(players = mine.players + (guest.playerId to guest)))
            setupApp(repo)
            val client = jsonClient()

            val body = client.get("/v1/sessions/$otherSessionId/lobbies").bodyAsText()

            val summary = JSON.decodeFromString<List<LobbySummaryDto>>(body).single()
            assertThat(summary.players).containsExactly(
                LobbySummaryPlayerDto("Alice", self = false, seat = 0),
                LobbySummaryPlayerDto("Bob", self = true, seat = 3),
            )
            assertThat(summary.owned).isEqualTo(false)
            assertThat(body).doesNotContain(sessionId)
            assertThat(body).doesNotContain(otherSessionId)
        }

    @Test
    fun `GET filters out lobbies the session is not a member of`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = SessionId(sessionId)
            val other = SessionId(otherSessionId)
            val mine = lobby(id = LobbyId.generate(), owner = owner)
            val theirs = lobby(id = LobbyId.generate(), owner = other)
            repo.save(mine)
            repo.save(theirs)
            setupApp(repo)
            val client = jsonClient()

            val response = client.get("/v1/sessions/$sessionId/lobbies")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val summaries = JSON.decodeFromString<List<LobbySummaryDto>>(response.bodyAsText())
            assertThat(summaries).hasSize(1)
            assertThat(summaries[0].id).isEqualTo(mine.id.value)
        }

    @Test
    fun `an account game is left out of the session list and answers only to its account`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = Player(SessionId(sessionId), Pseudonym("Alice"), baseInstant, userId = account)
            val held =
                lobby(id = LobbyId.generate(), owner = owner.sessionId)
                    .copy(ownerUserId = account, players = mapOf(owner.playerId to owner))
            repo.save(held)
            setupApp(repo)
            val client = jsonClient()

            val listed = client.get("/v1/sessions/$sessionId/lobbies").bodyAsText()
            val withoutAccount = client.delete("/v1/sessions/$sessionId").bodyAsText()

            assertThat(JSON.decodeFromString<List<LobbySummaryDto>>(listed)).hasSize(0)
            assertThat(JSON.decodeFromString<DeleteSessionResponseDto>(withoutAccount).deletedLobbies).isEqualTo(0)
            assertThat(repo.findById(held.id)).isNotNull()

            val withAccount = client.delete("/v1/sessions/$sessionId") { cookie(CookieNames.SESSION, ACCOUNT_COOKIE) }.bodyAsText()

            assertThat(JSON.decodeFromString<DeleteSessionResponseDto>(withAccount).deletedLobbies).isEqualTo(1)
        }

    @Test
    fun `DELETE leaves account seats alone once the account's session is revoked`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val owner = Player(SessionId(sessionId), Pseudonym("Alice"), baseInstant, userId = account)
            val held =
                lobby(id = LobbyId.generate(), owner = owner.sessionId)
                    .copy(ownerUserId = account, players = mapOf(owner.playerId to owner))
            repo.save(held)
            setupApp(repo, revokedButCached)

            val body = jsonClient().delete("/v1/sessions/$sessionId") { cookie(CookieNames.SESSION, ACCOUNT_COOKIE) }.bodyAsText()

            assertThat(JSON.decodeFromString<DeleteSessionResponseDto>(body).deletedLobbies).isEqualTo(0)
            assertThat(repo.findById(held.id)).isNotNull()
        }

    @Test
    fun `a guest session with a secret is listed and erased only with it`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val held = lobby(id = LobbyId.generate(), owner = SessionId(sessionId))
            repo.save(held)
            setupApp(repo)
            val client = jsonClient()
            val mine = "a".repeat(64)

            suspend fun list(secret: String?) = client.get("/v1/sessions/$sessionId/lobbies") { header("X-Session-Secret", secret) }.status

            suspend fun erase(secret: String?) = client.delete("/v1/sessions/$sessionId") { header("X-Session-Secret", secret) }.status

            assertThat(list(null)).isEqualTo(HttpStatusCode.OK)
            assertThat(list(mine)).isEqualTo(HttpStatusCode.OK)
            for (other in listOf("b".repeat(64), null)) {
                assertThat(list(other)).isEqualTo(HttpStatusCode.Forbidden)
                assertThat(erase(other)).isEqualTo(HttpStatusCode.Forbidden)
            }
            assertThat(list("short")).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(repo.findById(held.id)).isNotNull()

            assertThat(erase(mine)).isEqualTo(HttpStatusCode.OK)
            assertThat(repo.findById(held.id)).isNull()
            assertThat(list(null)).isEqualTo(HttpStatusCode.OK)
        }

    @Test
    fun `a guest leaves a game for good, and only with the secret of their session`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val guest = SessionId(sessionId)
            val shared = lobby(id = LobbyId.generate(), owner = SessionId(otherSessionId)).withGuest(guest)
            repo.save(shared)
            setupApp(repo)
            val client = jsonClient()

            suspend fun leave(
                id: String = shared.id.value,
                secret: String? = "a".repeat(64),
            ) = client.delete("/v1/sessions/$sessionId/lobbies/$id") { header("X-Session-Secret", secret) }

            client.get("/v1/sessions/$sessionId/lobbies") { header("X-Session-Secret", "a".repeat(64)) }
            for (other in listOf("b".repeat(64), null)) assertThat(leave(secret = other).status).isEqualTo(HttpStatusCode.Forbidden)
            assertThat(repo.findById(shared.id)!!.players.size).isEqualTo(2)

            val answers = List(2) { leave() } + leave(LobbyId.generate().value)
            for (answer in answers) assertThat(answer.status to answer.bodyAsText()).isEqualTo(HttpStatusCode.NoContent to "")
            assertThat(
                repo
                    .findById(shared.id)!!
                    .players.keys
                    .map { it.value },
            ).containsExactly(otherSessionId)
            assertThat(
                client.get("/v1/sessions/$sessionId/lobbies") { header("X-Session-Secret", "a".repeat(64)) }.bodyAsText(),
            ).isEqualTo("[]")

            assertThat(leave("0").bodyAsText()).contains("https://bliss.example/errors/invalid-lobby-id")
            assertThat(client.delete("/v1/sessions/x/lobbies/${shared.id.value}").bodyAsText()).contains("errors/invalid-session-id")
        }

    @Test
    fun `listing remembers nothing for a session without a seat`() =
        testApplication {
            setupApp(InMemoryLobbyRepository())
            val client = jsonClient()

            client.get("/v1/sessions/$sessionId/lobbies") { header("X-Session-Secret", "a".repeat(64)) }

            val other = client.get("/v1/sessions/$sessionId/lobbies") { header("X-Session-Secret", "b".repeat(64)) }
            assertThat(other.status).isEqualTo(HttpStatusCode.OK)
        }

    private val revokedButCached =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?): WhoAmI? = WhoAmI(account, Pseudonym("Alice"))

            override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = null
        }

    private val verifier =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?): WhoAmI? =
                WhoAmI(account, Pseudonym("Alice")).takeIf { rawCookieValue == ACCOUNT_COOKIE }

            override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = verify(rawCookieValue)
        }

    private fun ApplicationTestBuilder.setupApp(
        repo: InMemoryLobbyRepository,
        cookies: CookieVerifier = verifier,
        secrets: SessionSecrets = SessionSecrets(InMemorySessionSecretRepository()),
        groups: FriendGroupUseCases = FriendGroupUseCases(InMemoryFriendGroupRepository(), clock),
    ) {
        application {
            install(ServerContentNegotiation) { json(JSON) }
            install(StatusPages) {
                exception<IllegalArgumentException> { call, _ -> call.respond(HttpStatusCode.BadRequest) }
            }
            routing {
                sessions(
                    ListLobbiesForSession(repo, repo),
                    LeaveAsGuestUseCase(repo, clock),
                    EraseSessionUseCase(repo),
                    cookies,
                    secrets,
                    groups,
                    testRaces(repo).rooms,
                )
            }
        }
    }

    private val clock =
        object : Clock {
            override fun now() = baseInstant
        }

    private fun Lobby.withGuest(guest: SessionId) =
        Player(guest, Pseudonym("Bob"), baseInstant, seat = 1).let { copy(players = players + (it.playerId to it)) }

    // Defaults to IN_PROGRESS so the helper produces lobbies that the GET
    // listing returns. Per the ADR-0039 amendment of 2026-05-12, WAITING
    // lobbies are excluded from the "Mes parties" surface; tests that
    // need to cover that explicitly pass `state = WAITING`. IN_PROGRESS
    // and COMPLETED carry a GameSession because the Lobby invariant
    // requires one (see Lobby.kt:112).
    private fun lobby(
        id: LobbyId,
        owner: SessionId,
        title: LobbyTitle? = null,
        state: LobbyLifecycleState = LobbyLifecycleState.IN_PROGRESS,
        lastActivityAt: Instant = baseInstant,
    ): Lobby {
        val players = mapOf(Player(owner, Pseudonym("Alice"), baseInstant).let { it.playerId to it })
        val game: GameSession? =
            when (state) {
                LobbyLifecycleState.WAITING -> null
                LobbyLifecycleState.IN_PROGRESS ->
                    GameSession(puzzle(), emptyMap(), baseInstant, null)
                LobbyLifecycleState.COMPLETED ->
                    GameSession(puzzle(), emptyMap(), baseInstant, baseInstant.plusSeconds(60))
            }
        return Lobby(
            id = id,
            ownerSessionId = owner,
            players = players,
            state = state,
            gridConfig = GridConfig(15, 12),
            game = game,
            lastActivityAt = lastActivityAt,
            code = LobbyCode.generate(),
            title = title,
        )
    }

    private fun puzzle(): GamePuzzle =
        GamePuzzle(
            id = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c"),
            title = "Petite grille",
            language = "fr",
            width = 5,
            height = 5,
            cells = emptyList(),
            clues = emptyList(),
            createdAt = Instant.parse("2026-01-01T00:00:00Z"),
        )

    private fun ApplicationTestBuilder.jsonClient() = createClient { install(ContentNegotiation) { json(JSON) } }

    private companion object {
        private const val ACCOUNT_COOKIE = "account"
        private val JSON: Json =
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
            }
    }
}
