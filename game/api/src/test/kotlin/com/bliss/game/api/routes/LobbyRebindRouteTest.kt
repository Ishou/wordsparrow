package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEqualTo
import assertk.assertions.startsWith
import com.bliss.game.api.SystemClock
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.ProblemDetails
import com.bliss.game.api.testRaces
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.lobby.LobbyWriteCoordinator
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.ports.FriendGroupRepository
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.GroupOutcome
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.GroupName
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.SessionSecret
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryFriendGroupRepository
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import com.bliss.game.infrastructure.InMemorySessionSecretRepository
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.response.respondText
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Test
import java.time.Instant
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation as ServerContentNegotiation

class LobbyRebindRouteTest {
    private val anonSessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
    private val userId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c"
    private val whoAmI = WhoAmI(UserId(userId), Pseudonym.of("Marmotte 900"))

    @Test
    fun `rebind without Cookie header returns 401`() =
        testApplication {
            setupApp(AlwaysNullVerifier)

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `rebind with valid cookie and valid body returns 204`() =
        testApplication {
            setupApp(AlwaysValidVerifier(whoAmI))

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `rebind of a session that has a secret needs it`() =
        testApplication {
            val secrets = SessionSecrets(InMemorySessionSecretRepository())
            secrets.acceptsAndRemembers(SessionId(anonSessionId), SessionSecret("a".repeat(64)))
            setupApp(AlwaysValidVerifier(whoAmI), secrets = secrets)

            suspend fun rebind(secret: String) =
                client
                    .post("/v1/lobbies/players/rebind") {
                        header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                        header("X-Session-Secret", secret)
                        contentType(ContentType.Application.Json)
                        setBody("""{"anonSessionId":"$anonSessionId"}""")
                    }.status

            assertThat(rebind("b".repeat(64))).isEqualTo(HttpStatusCode.Forbidden)
            assertThat(rebind("a".repeat(64))).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `rebind moves the guest's place in a group to the account`() =
        testApplication {
            val groups = FriendGroupUseCases(InMemoryFriendGroupRepository(), SystemClock)
            val friend = GroupPlayer.Account(UserId("22222222-2222-2222-2222-222222222222"))
            val group = (groups.create(friend, Pseudonym("Anne"), GroupName.of("Nous")) as GroupOutcome.Done).value
            groups.join(GroupPlayer.Guest(SessionId(anonSessionId)), Pseudonym("Anon"), group.code)
            setupApp(AlwaysValidVerifier(whoAmI), groups = groups)

            client.post("/v1/lobbies/players/rebind") {
                header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                contentType(ContentType.Application.Json)
                setBody("""{"anonSessionId":"$anonSessionId"}""")
            }

            val members = groups.list(friend).single().members
            assertThat(members.last().player).isEqualTo(GroupPlayer.Account(whoAmI.userId))
            assertThat(members.last().pseudonym).isEqualTo(whoAmI.displayName)
        }

    @Test
    fun `rebind never holds two connections at once`() =
        testApplication {
            val coordinator = InMemoryLobbyWriteCoordinator()
            val store = InMemoryFriendGroupRepository()
            val pooled =
                object : FriendGroupRepository by store {
                    // The lock stands for the only connection of a pool, and the timeout for the wait for another one.
                    override suspend fun findByPlayer(player: GroupPlayer) =
                        withTimeout(500) { coordinator.withUserLock(whoAmI.userId) { store.findByPlayer(player) } }
                }
            setupApp(AlwaysValidVerifier(whoAmI), groups = FriendGroupUseCases(pooled, SystemClock), coordinator = coordinator)

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `rebind succeeds when the account is deleted once its seats have moved`() =
        testApplication {
            val refusing =
                object : FriendGroupRepository by InMemoryFriendGroupRepository() {
                    override suspend fun findByPlayer(player: GroupPlayer) = throw AccountDeletedException()
                }
            setupApp(AlwaysValidVerifier(whoAmI), groups = FriendGroupUseCases(refusing, SystemClock))

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `rebind refuses the reserved session id`() =
        testApplication {
            setupApp(AlwaysValidVerifier(whoAmI))

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"${SessionId.ANON.value}"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Forbidden)
        }

    @Test
    fun `unbind without Cookie header returns 401`() =
        testApplication {
            setupApp(AlwaysNullVerifier)

            val response =
                client.post("/v1/lobbies/players/unbind") {
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonPseudonym":"Anon 1234"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `unbind with valid cookie and valid body returns 204`() =
        testApplication {
            setupApp(AlwaysValidVerifier(whoAmI))

            val response =
                client.post("/v1/lobbies/players/unbind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonPseudonym":"Anon 1234"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `rebind for a deleted account returns 401 and leaves the guest seat`() =
        testApplication {
            val repo = InMemoryLobbyRepository()
            val clock =
                object : Clock {
                    override fun now(): Instant = Instant.parse("2026-05-18T12:00:00Z")
                }
            val lobby = CreateLobbyUseCase(repo, clock)(SessionId(anonSessionId), Pseudonym("Marmotte")).value
            repo.refuseAccount(whoAmI.userId, clock.now())
            setupApp(AlwaysValidVerifier(whoAmI), repo)

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(repo.findById(lobby.id)).isEqualTo(lobby)
        }

    @Test
    fun `rebind returns 401 when cached verify ok but verifyFresh returns null (revoked session)`() =
        testApplication {
            setupApp(StaleCacheVerifier(cached = whoAmI, fresh = null))

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=stale-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"$anonSessionId"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `unbind returns 401 when cached verify ok but verifyFresh returns null (revoked session)`() =
        testApplication {
            setupApp(StaleCacheVerifier(cached = whoAmI, fresh = null))

            val response =
                client.post("/v1/lobbies/players/unbind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=stale-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonPseudonym":"Anon 1234"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `rebind with valid cookie but invalid anonSessionId returns 400`() =
        testApplication {
            setupApp(AlwaysValidVerifier(whoAmI))

            val response =
                client.post("/v1/lobbies/players/rebind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonSessionId":"not-a-uuid"}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("\"status\":400")
        }

    @Test
    fun `unbind with valid cookie but empty anonPseudonym returns 400`() =
        testApplication {
            setupApp(AlwaysValidVerifier(whoAmI))

            val response =
                client.post("/v1/lobbies/players/unbind") {
                    header(HttpHeaders.Cookie, "${CookieNames.SESSION}=valid-token")
                    contentType(ContentType.Application.Json)
                    setBody("""{"anonPseudonym":""}""")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("\"status\":400")
        }

    private fun ApplicationTestBuilder.setupApp(
        verifier: CookieVerifier,
        repo: InMemoryLobbyRepository = InMemoryLobbyRepository(),
        secrets: SessionSecrets = SessionSecrets(InMemorySessionSecretRepository()),
        groups: FriendGroupUseCases = FriendGroupUseCases(InMemoryFriendGroupRepository(), SystemClock),
        coordinator: LobbyWriteCoordinator = InMemoryLobbyWriteCoordinator(),
    ) {
        application {
            install(ServerContentNegotiation) { json(JSON) }
            install(StatusPages) {
                exception<IllegalArgumentException> { call, cause ->
                    call.respondText(
                        text =
                            Json.encodeToString(
                                ProblemDetails.serializer(),
                                ProblemDetails(
                                    type = "about:blank",
                                    title = "Requête invalide",
                                    status = HttpStatusCode.BadRequest.value,
                                    detail = cause.message,
                                    instance = call.request.local.uri,
                                ),
                            ),
                        contentType = ContentType.parse("application/problem+json"),
                        status = HttpStatusCode.BadRequest,
                    )
                }
            }
            routing {
                lobbyRebind(verifier, repo, coordinator, secrets, groups, testRaces(repo).rooms)
            }
        }
    }

    private companion object {
        private val JSON: Json =
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
            }
    }

    private object AlwaysNullVerifier : CookieVerifier {
        override suspend fun verify(rawCookieValue: String?): WhoAmI? = null

        override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = null
    }

    private class AlwaysValidVerifier(
        private val result: WhoAmI,
    ) : CookieVerifier {
        override suspend fun verify(rawCookieValue: String?): WhoAmI? = result

        override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = result
    }

    // Cached lookup succeeds (stale cache entry) but fresh re-verify diverges; mirrors a revoked session.
    private class StaleCacheVerifier(
        private val cached: WhoAmI?,
        private val fresh: WhoAmI?,
    ) : CookieVerifier {
        override suspend fun verify(rawCookieValue: String?): WhoAmI? = cached

        override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = fresh
    }
}
