package com.bliss.game.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEqualTo
import assertk.assertions.isFalse
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNotNull
import assertk.assertions.isNull
import assertk.assertions.isTrue
import assertk.assertions.matches
import assertk.assertions.startsWith
import com.bliss.game.api.SessionManager
import com.bliss.game.api.dto.CreateLobbyRequestDto
import com.bliss.game.api.dto.LobbyResponseDto
import com.bliss.game.api.module
import com.bliss.game.api.testRaces
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.ports.Clock
import com.bliss.game.application.usecases.ClaimLobbyOwnershipUseCase
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.JoinLobbyUseCase
import com.bliss.game.application.usecases.LeaveLobbyUseCase
import com.bliss.game.application.usecases.LeaveMembershipUseCase
import com.bliss.game.application.usecases.RelinquishOwnershipByUserUseCase
import com.bliss.game.application.usecases.RelinquishOwnershipUseCase
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.UserId
import com.bliss.game.infrastructure.InMemoryLobbyRepository
import com.bliss.game.infrastructure.InMemoryLobbyWriteCoordinator
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.cookie
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.http.contentType
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import org.junit.jupiter.api.Test
import java.time.Instant
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation as ServerContentNegotiation

/**
 * Wire-path tests for `/v1/lobbies` via Ktor [testApplication]. Asserts the
 * full HTTP envelope (status, Content-Type, headers, body shape) and a
 * round-trip through [LobbyResponseDto] as a schema-drift guard.
 *
 * Test names use ASCII hyphens only — non-ASCII (em-dash, etc.) crashes
 * compileTestKotlin under POSIX-locale CI runners because the class-file
 * path becomes unmappable.
 */
class LobbiesRouteTest {
    private val ownerSessionId = "0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6b"
    private val ownerPseudonym = "Joueur 1234"

    @Test
    fun `POST with a valid session creates a lobby, returns 201 with Location header and a body matching LobbyResponseDto`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym(ownerPseudonym),
                    ),
                ),
        ) { client, _ ->
            val response =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, ownerPseudonym))
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Created)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/json")
            val location = response.headers[HttpHeaders.Location]
            assertThat(location).isNotNull()
            assertThat(location!!).matches(Regex("^/v1/lobbies/[1-9A-HJ-NP-Za-km-z]{8}$"))

            val body = response.bodyAsText()
            val lobby = JSON.decodeFromString<LobbyResponseDto>(body)
            assertThat(lobby.id).matches(Regex("^[1-9A-HJ-NP-Za-km-z]{8}$"))
            assertThat(lobby.ownerSessionId).isEqualTo(ownerSessionId)
            assertThat(lobby.players.size).isEqualTo(1)
            assertThat(lobby.players[0].sessionId).isEqualTo(ownerSessionId)
            assertThat(lobby.players[0].pseudonym).isEqualTo(ownerPseudonym)
            assertThat(lobby.state).isEqualTo("WAITING")
            assertThat(lobby.gridConfig.width).isEqualTo(28)
            assertThat(lobby.gridConfig.height).isEqualTo(20)
            // game is null while WAITING; ADR-0003 §6 requires the field to
            // be on the wire (absence and null are distinct). Inspect raw
            // JSON to verify the field was emitted, not omitted.
            val json = Json.parseToJsonElement(body) as JsonObject
            assertThat(json.containsKey("game")).isEqualTo(true)
            // `code` is now minted at lobby creation — pattern-matches the
            // `^[A-HJKM-NP-Z2-9]{6}$` Crockford-style alphabet declared in the
            // openapi schema. Phase 2 of the join-by-code wave.
            assertThat(json.containsKey("code")).isEqualTo(true)
            val code = lobby.code
            assertThat(code).isNotNull()
            assertThat(code!!).matches(Regex("^[A-HJKM-NP-Z2-9]{6}$"))
            // ADR-0098 §2: a freshly-created lobby has an owner, so ownerless is false and on the wire (required).
            assertThat(json.containsKey("ownerless")).isEqualTo(true)
            assertThat(lobby.ownerless).isFalse()
        }

    @Test
    fun `GET on the just-created lobby returns 200 with the same body shape`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym(ownerPseudonym),
                    ),
                ),
        ) { client, _ ->
            val created =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, ownerPseudonym))
                }
            val lobbyId = JSON.decodeFromString<LobbyResponseDto>(created.bodyAsText()).id

            val response = client.get("/v1/lobbies/$lobbyId")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/json")
            val body = response.bodyAsText()
            val lobby = JSON.decodeFromString<LobbyResponseDto>(body)
            assertThat(lobby.id).isEqualTo(lobbyId)
            assertThat(lobby.ownerSessionId).isEqualTo(ownerSessionId)
            assertThat(lobby.state).isEqualTo("WAITING")
            assertThat("code" in (Json.parseToJsonElement(body) as JsonObject)).isFalse()
        }

    @Test
    fun `GET says which players of a waiting room are absent`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(UserId("11111111-1111-1111-1111-111111111111"), Pseudonym(ownerPseudonym))),
        ) { client, repo ->
            val created =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, ownerPseudonym))
                }
            val id = LobbyId(JSON.decodeFromString<LobbyResponseDto>(created.bodyAsText()).id)

            suspend fun hostIsAbsent() =
                JSON
                    .decodeFromString<LobbyResponseDto>(client.get("/v1/lobbies/${id.value}").bodyAsText())
                    .players
                    .single()
                    .absent

            suspend fun hostArrived(at: Instant) =
                repo.mutate(id) { lobby -> lobby.copy(players = lobby.players.mapValues { it.value.copy(joinedAt = at) }) }
            hostArrived(Instant.now())
            assertThat(hostIsAbsent()).isFalse()
            hostArrived(Instant.now().minusSeconds(60))
            assertThat(hostIsAbsent()).isTrue()
        }

    @Test
    fun `GET on a non-existent lobbyId returns 404 with RFC 7807 problem json`() =
        testApplication {
            application { module() }

            // Valid base58 nanoid pattern but no lobby was created with this id.
            val response = client.get("/v1/lobbies/abcdefgh")

            assertProblem(response, HttpStatusCode.NotFound, "https://bliss.example/errors/lobby-not-found")
        }

    @Test
    fun `POST with a non-UUID ownerSessionId returns 400 before the auth check`() =
        testApplication {
            application { module() }
            val client = jsonClient()
            val invalidCreateUri = "https://bliss.example/errors/invalid-lobby-create-request"

            // Non-UUID sessionId still 400s before the pseudonym check, which is now server-derived (ADR-0083).
            val badSession = client.post("/v1/lobbies") { jsonBody(CreateLobbyRequestDto("not-a-uuid", ownerPseudonym)) }
            assertProblem(badSession, HttpStatusCode.BadRequest, invalidCreateUri)
        }

    @Test
    fun `POST refuses the reserved session id`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(UserId("11111111-1111-1111-1111-111111111111"), Pseudonym(ownerPseudonym))),
        ) { client, _ ->
            val response =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(SessionId.ANON.value, ownerPseudonym))
                }

            assertProblem(response, HttpStatusCode.BadRequest, "https://bliss.example/errors/invalid-lobby-create-request")
        }

    @Test
    fun `POST for a deleted account returns 401 and creates nothing`() {
        val account = UserId("11111111-1111-1111-1111-111111111111")
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(account, Pseudonym(ownerPseudonym)))) { client, repo ->
            repo.refuseAccount(account, Instant.now())

            val response =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, ownerPseudonym))
                }

            assertProblem(response, HttpStatusCode.Unauthorized, "https://bliss.example/errors/auth-required")
            assertThat(repo.findActiveByOwnerUser(account)).isNull()
        }
    }

    @Test
    fun `GET with an invalid lobbyId shape returns 400 with RFC 7807 problem json`() =
        testApplication {
            application { module() }

            // '!' is not in the base58 alphabet. The route's LobbyId(...)
            // value-class init throws IllegalArgumentException; the route
            // catches it and emits a typed problem document.
            val response = client.get("/v1/lobbies/not-bs!")

            assertProblem(response, HttpStatusCode.BadRequest, "https://bliss.example/errors/invalid-lobby-id")
        }

    @Test
    fun `GET by-code returns 200 with the same lobby as the create response`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym(ownerPseudonym),
                    ),
                ),
        ) { client, _ ->
            val created =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, ownerPseudonym))
                }
            val createdLobby = JSON.decodeFromString<LobbyResponseDto>(created.bodyAsText())
            val code = createdLobby.code!!

            val response = client.get("/v1/lobbies/by-code/$code")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val resolved = JSON.decodeFromString<LobbyResponseDto>(response.bodyAsText())
            assertThat(resolved.id).isEqualTo(createdLobby.id)
            assertThat(resolved.code).isEqualTo(code)
        }

    @Test
    fun `GET by-code with an unknown but well-formed code returns 404`() =
        testApplication {
            application { module() }

            // Pattern-valid but no lobby was minted with this code.
            val response = client.get("/v1/lobbies/by-code/A2B3C4")

            assertProblem(response, HttpStatusCode.NotFound, "https://bliss.example/errors/lobby-not-found")
        }

    @Test
    fun `GET by-code with a malformed code returns 400`() =
        testApplication {
            application { module() }

            // Lower-case 'a' is outside the Crockford alphabet; LobbyCode
            // init rejects it and the route emits a typed problem.
            val response = client.get("/v1/lobbies/by-code/a2b3c4")

            assertProblem(response, HttpStatusCode.BadRequest, "https://bliss.example/errors/invalid-lobby-code")
        }

    @Test
    fun `POST with a valid session cookie uses the cookie pseudonym and userId, ignoring the request body pseudonym`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym("Isho"),
                    ),
                ),
        ) { client, repo ->
            val response =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Marmotte"))
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Created)
            val lobby = JSON.decodeFromString<LobbyResponseDto>(response.bodyAsText())
            assertThat(lobby.players[0].pseudonym).isEqualTo("Isho")
            // Domain-level invariant: the persisted owner Player carries the verified userId.
            val saved =
                repo.findById(
                    com.bliss.game.domain
                        .LobbyId(lobby.id),
                )!!
            val owner =
                saved.seatBySession(
                    com.bliss.game.domain
                        .SessionId(ownerSessionId),
                )!!
            assertThat(owner.userId).isEqualTo(UserId("11111111-1111-1111-1111-111111111111"))
            assertThat(owner.pseudonym).isEqualTo(Pseudonym("Isho"))
        }

    @Test
    fun `POST with no session returns 401 - guests cannot host (ADR-0083)`() =
        testApplicationWithVerifier(verifier = stubVerifier(null)) { client, _ ->
            val response =
                client.post("/v1/lobbies") {
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Marmotte"))
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    // ADR-0083 free-player quota: a second host from a distinct session reopens the same WAITING lobby, keyed per userId.
    @Test
    fun `POST twice for the same free player returns the same lobby (per-user dedup)`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym("Isho"),
                    ),
                ),
        ) { client, _ ->
            val first =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Isho"))
                }
            val secondSession = "0190e3b2-1c45-7d2e-9a3f-b0c1d2e3f4a5"
            val second =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(secondSession, "Isho"))
                }

            assertThat(first.status).isEqualTo(HttpStatusCode.Created)
            assertThat(second.status).isEqualTo(HttpStatusCode.Created)
            val firstId = JSON.decodeFromString<LobbyResponseDto>(first.bodyAsText()).id
            val secondId = JSON.decodeFromString<LobbyResponseDto>(second.bodyAsText()).id
            assertThat(secondId).isEqualTo(firstId)
        }

    // ADR-0083 subscriber quota: the `multiplayer:host-unlimited` capability (from server-side whoami) bypasses the dedup.
    @Test
    fun `POST twice for a subscriber mints a distinct lobby each time`() =
        testApplicationWithVerifier(
            verifier =
                stubVerifier(
                    WhoAmI(
                        userId = UserId("11111111-1111-1111-1111-111111111111"),
                        displayName = Pseudonym("Isho"),
                        capabilities = setOf("multiplayer:host-unlimited"),
                    ),
                ),
        ) { client, _ ->
            val first =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Isho"))
                }
            val second =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Isho"))
                }

            val firstId = JSON.decodeFromString<LobbyResponseDto>(first.bodyAsText()).id
            val secondId = JSON.decodeFromString<LobbyResponseDto>(second.bodyAsText()).id
            assertThat(secondId).isNotEqualTo(firstId)
        }

    @Test
    fun `POST with authed cookie returns 401 when verifyFresh diverges from verify (revoked session)`() =
        testApplicationWithVerifier(
            verifier =
                divergentVerifier(
                    cached =
                        WhoAmI(
                            userId = UserId("11111111-1111-1111-1111-111111111111"),
                            displayName = Pseudonym("Isho"),
                        ),
                    fresh = null,
                ),
        ) { client, _ ->
            val response =
                client.post("/v1/lobbies") {
                    cookie(name = "__Secure-ws_session", value = "stale-cookie")
                    jsonBody(CreateLobbyRequestDto(ownerSessionId, "Marmotte"))
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    // ---- claim-ownership endpoint (ADR-0098 §2) ----

    private val userA = UserId("11111111-1111-1111-1111-111111111111")
    private val userB = UserId("22222222-2222-2222-2222-222222222222")
    private val userC = UserId("33333333-3333-3333-3333-333333333333")
    private val sessionB = "0190e3b2-1c45-7d2e-9a3f-b0c1d2e3f4a5"
    private val sessionC = "0190e3c9-9f88-7a11-8b22-c3d4e5f60718"

    private val seedClock =
        object : Clock {
            override fun now(): Instant = Instant.parse("2026-05-18T12:00:00Z")
        }

    @Test
    fun `POST ownership without a session returns 401 - guests cannot claim`() =
        testApplicationWithVerifier(verifier = stubVerifier(null)) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)
            val response = client.post("/v1/lobbies/${lobbyId.value}/ownership")

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    @Test
    fun `POST ownership returns 401 when verifyFresh diverges from verify (revoked session)`() =
        testApplicationWithVerifier(
            verifier =
                divergentVerifier(
                    cached = WhoAmI(userB, Pseudonym("Bob")),
                    fresh = null,
                ),
        ) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)
            val response =
                client.post("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stale-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    @Test
    fun `POST ownership against a non-existent lobbyId returns 404`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(userB, Pseudonym("Bob"))),
        ) { client, _ ->
            // Valid base58 nanoid pattern but no lobby was created with this id.
            val response =
                client.post("/v1/lobbies/abcdefgh/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.NotFound, "https://bliss.example/errors/lobby-not-found")
        }

    @Test
    fun `POST ownership by a player not present in the lobby returns 403`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(userC, Pseudonym("Charlie"))),
        ) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)
            val response =
                client.post("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Forbidden, "https://bliss.example/errors/lobby-claim-forbidden")
        }

    @Test
    fun `POST ownership on a still-owned lobby returns 403`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(userB, Pseudonym("Bob"))),
        ) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response =
                client.post("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Forbidden, "https://bliss.example/errors/lobby-claim-forbidden")
        }

    @Test
    fun `POST ownership when the claimer already owns an active game returns 409`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(userB, Pseudonym("Bob"))),
        ) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)
            // userB already owns another active (WAITING) game -> over quota.
            CreateLobbyUseCase(repo, seedClock)(SessionId(sessionC), Pseudonym("Bob"), ownerUserId = userB)

            val response =
                client.post("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Conflict, "https://bliss.example/errors/active-game-quota-exceeded")
        }

    @Test
    fun `POST ownership on an ownerless lobby by a present player under quota returns 200 and sets the owner`() =
        testApplicationWithVerifier(
            verifier = stubVerifier(WhoAmI(userB, Pseudonym("Bob"))),
        ) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)

            val response =
                client.post("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<LobbyResponseDto>(response.bodyAsText())
            assertThat(body.ownerSessionId).isEqualTo(sessionB)
            // owner_user_id is server-side only; assert it via the repository.
            val saved = repo.findById(lobbyId)!!
            assertThat(saved.ownerUserId).isEqualTo(userB)
            assertThat(saved.isOwnerless()).isFalse()
            assertThat(body.code).isEqualTo(saved.code.value)
        }

    // ---- relinquish-ownership endpoint (ADR-0098 §2 + 2026-07-08 amendment) ----

    @Test
    fun `DELETE ownership without a session returns 401 - guests cannot relinquish`() =
        testApplicationWithVerifier(verifier = stubVerifier(null)) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response = client.delete("/v1/lobbies/${lobbyId.value}/ownership")

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    @Test
    fun `DELETE ownership returns 401 when verifyFresh diverges from verify (revoked session)`() =
        testApplicationWithVerifier(
            verifier = divergentVerifier(cached = WhoAmI(userA, Pseudonym("Alice")), fresh = null),
        ) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stale-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    @Test
    fun `DELETE ownership against a non-existent lobbyId returns 404`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, _ ->
            val response =
                client.delete("/v1/lobbies/abcdefgh/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.NotFound, "https://bliss.example/errors/lobby-not-found")
        }

    @Test
    fun `DELETE ownership with an invalid lobbyId shape returns 400`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, _ ->
            val response =
                client.delete("/v1/lobbies/not-bs!/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.BadRequest, "https://bliss.example/errors/invalid-lobby-id")
        }

    @Test
    fun `DELETE ownership by a non-owner returns 403`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userC, Pseudonym("Charlie")))) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Forbidden, "https://bliss.example/errors/lobby-relinquish-forbidden")
            // Ownership untouched by a rejected relinquish.
            assertThat(repo.findById(lobbyId)!!.ownerUserId).isEqualTo(userA)
        }

    @Test
    fun `DELETE ownership by the owner returns 200 with an ownerless lobby and nulls owner_user_id`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<LobbyResponseDto>(response.bodyAsText())
            assertThat(body.ownerless).isTrue()
            // owner_user_id is server-side only; reload proves the NULL persisted.
            val saved = repo.findById(lobbyId)!!
            assertThat(saved.ownerUserId).isEqualTo(null)
            assertThat(saved.isOwnerless()).isTrue()
        }

    // ADR-0055/0098: relinquishing a solo game destroys the lobby; the 200 body is the terminal ownerless snapshot.
    @Test
    fun `DELETE ownership by the sole owner destroys the lobby and returns 200`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, repo ->
            val lobbyId =
                CreateLobbyUseCase(repo, seedClock)(SessionId(ownerSessionId), Pseudonym("Alice"), ownerUserId = userA).value.id

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = JSON.decodeFromString<LobbyResponseDto>(response.bodyAsText())
            assertThat(body.ownerless).isTrue()
            assertThat(repo.findById(lobbyId)).isNull()
        }

    @Test
    fun `DELETE ownership on an already-ownerless lobby returns 403`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, repo ->
            val lobbyId = seedOwnerlessLobby(repo)

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/ownership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Forbidden, "https://bliss.example/errors/lobby-relinquish-forbidden")
        }

    // ---- leave-membership endpoint (ADR-0098 amendment 2026-07-08) ----

    @Test
    fun `DELETE membership without a session returns 401`() =
        testApplicationWithVerifier(verifier = stubVerifier(null)) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response = client.delete("/v1/lobbies/${lobbyId.value}/membership")

            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
            assertThat(response.bodyAsText()).contains("auth-required")
        }

    @Test
    fun `DELETE membership against a non-existent lobbyId returns 404`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, _ ->
            val response =
                client.delete("/v1/lobbies/abcdefgh/membership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.NotFound, "https://bliss.example/errors/lobby-not-found")
        }

    @Test
    fun `DELETE membership by a caller with no seat returns 403`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userC, Pseudonym("Charlie")))) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)
            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/membership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertProblem(response, HttpStatusCode.Forbidden, "https://bliss.example/errors/lobby-membership-forbidden")
        }

    // Owner alone -> relinquish + drop the only seat -> ownerless-and-empty -> destroyed (ADR-0055/0098).
    @Test
    fun `DELETE membership by the sole owner deletes the lobby and returns 204`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, repo ->
            val lobbyId =
                CreateLobbyUseCase(repo, seedClock)(SessionId(ownerSessionId), Pseudonym("Alice"), ownerUserId = userA).value.id

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/membership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
            assertThat(repo.findById(lobbyId)).isNull()
        }

    // Owner with a co-player -> ownership relinquished, lobby survives host-less, co-player kept (ADR-0098 §2).
    @Test
    fun `DELETE membership by an owner with a co-player leaves the lobby ownerless with the co-player kept`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userA, Pseudonym("Alice")))) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/membership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
            val saved = repo.findById(lobbyId)!!
            assertThat(saved.ownerUserId).isNull()
            assertThat(saved.isOwnerless()).isTrue()
            assertThat((saved.seatBySession(SessionId(ownerSessionId)) != null)).isFalse()
            assertThat((saved.seatBySession(SessionId(sessionB)) != null)).isTrue()
        }

    // Non-owner among others -> only their seat is dropped; the lobby stays owned (ADR-0098 §2).
    @Test
    fun `DELETE membership by a non-owner co-player drops only their seat and keeps the lobby owned`() =
        testApplicationWithVerifier(verifier = stubVerifier(WhoAmI(userB, Pseudonym("Bob")))) { client, repo ->
            val lobbyId = seedOwnedLobbyWithMember(repo)

            val response =
                client.delete("/v1/lobbies/${lobbyId.value}/membership") {
                    cookie(name = "__Secure-ws_session", value = "stub-cookie")
                }

            assertThat(response.status).isEqualTo(HttpStatusCode.NoContent)
            val saved = repo.findById(lobbyId)!!
            assertThat(saved.ownerUserId).isEqualTo(userA)
            assertThat((saved.seatBySession(SessionId(sessionB)) != null)).isFalse()
            assertThat((saved.seatBySession(SessionId(ownerSessionId)) != null)).isTrue()
        }

    /** Ownerless lobby: owner userA relinquishes after userB (sessionB) joins, leaving userB present and claimable. */
    private suspend fun seedOwnerlessLobby(repo: InMemoryLobbyRepository): LobbyId {
        val lobbyId = seedOwnedLobbyWithMember(repo)
        RelinquishOwnershipUseCase(repo, seedClock)(lobbyId, SessionId(ownerSessionId), userA)
        return lobbyId
    }

    /**
     * Lobby owned by userA (sessionA) with userB (sessionB) joined as a member whose seat carries userB
     * (via the ADR-0066 rebind, so the cookie-only claim can resolve the seat by userId). Still owned.
     */
    private suspend fun seedOwnedLobbyWithMember(repo: InMemoryLobbyRepository): LobbyId {
        val lobby = CreateLobbyUseCase(repo, seedClock)(SessionId(ownerSessionId), Pseudonym("Alice"), ownerUserId = userA).value
        val code = repo.findById(lobby.id)!!.code.value
        JoinLobbyUseCase(repo, seedClock)(lobby.id, SessionId(sessionB), Pseudonym("Bob"), code, userB)
        repo.rebindAnonSeats(stubConnection, SessionId(sessionB), userB, Pseudonym("Bob"))
        return lobby.id
    }

    // InMemory rebindAnonSeats ignores the JDBC connection; a no-op proxy satisfies the signature.
    private val stubConnection: java.sql.Connection =
        java.lang.reflect.Proxy
            .newProxyInstance(
                java.sql.Connection::class.java.classLoader,
                arrayOf(java.sql.Connection::class.java),
            ) { _, _, _ -> null } as java.sql.Connection

    private fun stubVerifier(returning: WhoAmI?): CookieVerifier =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?): WhoAmI? = returning

            override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = returning
        }

    private fun divergentVerifier(
        cached: WhoAmI?,
        fresh: WhoAmI?,
    ): CookieVerifier =
        object : CookieVerifier {
            override suspend fun verify(rawCookieValue: String?): WhoAmI? = cached

            override suspend fun verifyFresh(rawCookieValue: String?): WhoAmI? = fresh
        }

    private fun testApplicationWithVerifier(
        verifier: CookieVerifier,
        block: suspend (io.ktor.client.HttpClient, InMemoryLobbyRepository) -> Unit,
    ) = testApplication {
        val repo = InMemoryLobbyRepository()
        val clock =
            object : Clock {
                override fun now(): Instant = Instant.parse("2026-05-18T12:00:00Z")
            }
        val createLobby = CreateLobbyUseCase(repo, clock)
        val claimOwnership = ClaimLobbyOwnershipUseCase(repo, clock)
        val relinquishOwnership = RelinquishOwnershipByUserUseCase(repo, clock)
        val leaveMembership = LeaveMembershipUseCase(repo, LeaveLobbyUseCase(repo, clock), relinquishOwnership)
        val sessionManager = SessionManager()
        application {
            // Uses production REST_JSON so encodeDefaults/explicitNulls wire-contract assertions hold (ADR-0003 §6).
            install(ServerContentNegotiation) { json(com.bliss.game.api.REST_JSON) }
            routing {
                lobbies(
                    createLobby = createLobby,
                    claimOwnership = claimOwnership,
                    relinquishOwnership = relinquishOwnership,
                    leaveMembership = leaveMembership,
                    repo = repo,
                    sessionManager = sessionManager,
                    cookieVerifier = verifier,
                    coordinator = InMemoryLobbyWriteCoordinator(),
                    rooms = testRaces(repo, sessionManager, openedLongAgo = true).rooms,
                )
            }
        }
        val client = createClient { install(ContentNegotiation) { json(JSON) } }
        block(client, repo)
    }

    private suspend fun assertProblem(
        response: io.ktor.client.statement.HttpResponse,
        expectedStatus: HttpStatusCode,
        expectedTypeUri: String,
    ) {
        assertThat(response.status).isEqualTo(expectedStatus)
        assertThat(response.headers["Content-Type"]!!).startsWith("application/problem+json")
        val body = response.bodyAsText()
        assertThat(body).contains("\"status\":${expectedStatus.value}")
        assertThat(body).contains(expectedTypeUri)
    }

    private fun ApplicationTestBuilder.jsonClient() = createClient { install(ContentNegotiation) { json(JSON) } }

    private companion object {
        // Match the server-side Json: ignore unknown keys (forward-compat),
        // skip explicit nulls when serializing requests.
        private val JSON: Json =
            Json {
                ignoreUnknownKeys = true
                explicitNulls = false
            }
    }
}

private fun io.ktor.client.request.HttpRequestBuilder.jsonBody(payload: CreateLobbyRequestDto) {
    contentType(ContentType.Application.Json)
    setBody(payload)
}
