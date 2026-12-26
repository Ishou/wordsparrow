package com.bliss.identity.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.isEqualTo
import com.bliss.identity.api.Wiring
import com.bliss.identity.api.auth.SessionCookies
import com.bliss.identity.api.config.AppleClientConfig
import com.bliss.identity.api.config.GoogleClientConfig
import com.bliss.identity.api.config.IdentityApiConfig
import com.bliss.identity.api.module
import com.bliss.identity.application.usecases.GetProgressUseCase
import com.bliss.identity.application.usecases.ListProgressChangesUseCase
import com.bliss.identity.application.usecases.ListProgressUseCase
import com.bliss.identity.application.usecases.MAX_PAYLOAD_BYTES
import com.bliss.identity.application.usecases.MAX_PUZZLES_PER_USER
import com.bliss.identity.application.usecases.PutProgressUseCase
import com.bliss.identity.application.usecases.WhoAmIUseCase
import com.bliss.identity.domain.progress.PuzzleId
import com.bliss.identity.domain.progress.PuzzleProgress
import com.bliss.identity.domain.session.Session
import com.bliss.identity.domain.session.SessionId
import com.bliss.identity.domain.user.DisplayName
import com.bliss.identity.domain.user.User
import com.bliss.identity.domain.user.UserId
import com.bliss.identity.infrastructure.persistence.InMemoryPuzzleProgressRepository
import com.bliss.identity.infrastructure.persistence.InMemorySessionRepository
import com.bliss.identity.infrastructure.persistence.InMemoryUserRepository
import com.bliss.identity.infrastructure.testdoubles.FixedClock
import io.ktor.client.request.cookie
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.put
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.Duration
import java.time.Instant
import java.util.Base64
import java.util.UUID

class ProgressRouteTest {
    private val now: Instant = Instant.parse("2026-06-28T12:00:00Z")
    private val userId = UserId(UUID.randomUUID())
    private val sessionId = SessionId(UUID.randomUUID())
    private val puzzleId = UUID.randomUUID()

    private val testConfig =
        IdentityApiConfig(
            port = 0,
            publicHost = "localhost",
            google = GoogleClientConfig("g-client", "g-secret"),
            apple = AppleClientConfig("a-svc", "a-team", "a-key", "-----BEGIN PRIVATE KEY-----\n-----END PRIVATE KEY-----"),
            allowedReturnOrigins = listOf("https://wordsparrow.example"),
        )

    private val repo = InMemoryPuzzleProgressRepository()

    private fun newWiring(progressRepo: InMemoryPuzzleProgressRepository = repo): Wiring {
        val users = InMemoryUserRepository()
        val sessions = InMemorySessionRepository()
        runBlocking {
            users.create(User(userId, DisplayName.of("Alice"), now, now))
            sessions.create(Session(sessionId, userId, now, now, null))
        }
        val whoAmI = WhoAmIUseCase(users, sessions, FixedClock(now), Duration.ofDays(7))
        return Wiring.forTesting(
            whoAmI = whoAmI,
            listProgress = ListProgressUseCase(progressRepo),
            listProgressChanges = ListProgressChangesUseCase(progressRepo, FixedClock(now)),
            getProgress = GetProgressUseCase(progressRepo),
            putProgress = PutProgressUseCase(progressRepo, FixedClock(now)),
        )
    }

    @Test
    fun `put without cookie returns 401`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val response =
                client.put("/v1/users/me/progress/$puzzleId") {
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{}}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `get for an unknown puzzle returns 404`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val response =
                client.get("/v1/users/me/progress/$puzzleId") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
        }

    @Test
    fun `put then list returns the stored entry`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            client.put("/v1/users/me/progress/$puzzleId") {
                cookie(SessionCookies.NAME, sessionId.value.toString())
                header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                setBody("{\"payload\":{\"cells\":{\"a1\":\"X\"}}}")
            }
            val response =
                client.get("/v1/users/me/progress") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            val body = response.bodyAsText()
            assertThat(body).contains("\"puzzleId\":\"$puzzleId\"")
            assertThat(body).contains("\"updatedAt\":\"$now\"")
        }

    @Test
    fun `put with a stale baseUpdatedAt returns 409`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            client.put("/v1/users/me/progress/$puzzleId") {
                cookie(SessionCookies.NAME, sessionId.value.toString())
                header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                setBody("{\"payload\":{}}")
            }
            val response =
                client.put("/v1/users/me/progress/$puzzleId") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{\"a\":1},\"baseUpdatedAt\":\"2020-01-01T00:00:00Z\"}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.Conflict)
            val body = Json.parseToJsonElement(response.bodyAsText()).jsonObject
            assertThat(body.getValue("status").jsonPrimitive.content).isEqualTo("409")
            assertThat(body.getValue("current")).isEqualTo(
                Json.parseToJsonElement("{\"puzzleId\":\"$puzzleId\",\"payload\":{},\"updatedAt\":\"$now\"}"),
            )
        }

    @Test
    fun `list with a limit pages by cursor, and without parameters keeps the full set's shape`() {
        val stored = InMemoryPuzzleProgressRepository()
        val ids = List(3) { UUID.randomUUID() }
        runBlocking {
            ids.forEachIndexed { i, id ->
                stored.upsert(PuzzleProgress(userId, PuzzleId(id), "{}", now.minusSeconds(100L - i)), null)
            }
        }
        testApplication {
            application { module(newWiring(stored), testConfig) }

            suspend fun list(query: String) =
                Json
                    .parseToJsonElement(
                        client.get("/v1/users/me/progress$query") { cookie(SessionCookies.NAME, sessionId.value.toString()) }.bodyAsText(),
                    ).jsonObject

            fun puzzles(page: JsonObject) =
                page.getValue("items").jsonArray.map {
                    it.jsonObject
                        .getValue("puzzleId")
                        .jsonPrimitive.content
                }

            val first = list("?limit=2")
            assertThat(puzzles(first)).isEqualTo(ids.take(2).map { "$it" })
            assertThat(first.getValue("hasMore").jsonPrimitive.content).isEqualTo("true")
            val second = list("?cursor=${first.getValue("nextCursor").jsonPrimitive.content}")
            assertThat(puzzles(second)).isEqualTo(ids.drop(2).map { "$it" })
            assertThat(second.getValue("hasMore").jsonPrimitive.content).isEqualTo("false")
            assertThat(list("").keys).isEqualTo(setOf("items"))
        }
    }

    @Test
    fun `list rejects a cursor or limit it cannot use`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val far = Base64.getUrlEncoder().encodeToString("${Long.MAX_VALUE}.$puzzleId".toByteArray())
            for (query in listOf("cursor=", "cursor=abc", "cursor=%C3%A9", "cursor=$far", "limit=0", "limit=201", "limit=x")) {
                val response =
                    client.get("/v1/users/me/progress?$query") { cookie(SessionCookies.NAME, sessionId.value.toString()) }
                assertThat(response.status, query).isEqualTo(HttpStatusCode.BadRequest)
            }
        }

    @Test
    fun `put with a non-object payload returns 400`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val response =
                client.put("/v1/users/me/progress/$puzzleId") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":\"not-an-object\"}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
        }

    @Test
    fun `put with a non-UUID puzzleId returns 400`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val response =
                client.put("/v1/users/me/progress/not-a-uuid") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{}}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
        }

    @Test
    fun `put over the size cap returns 413`() =
        testApplication {
            application { module(newWiring(), testConfig) }
            val big = "a".repeat(MAX_PAYLOAD_BYTES + 1)
            val response =
                client.put("/v1/users/me/progress/$puzzleId") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{\"x\":\"$big\"}}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.PayloadTooLarge)
        }

    @Test
    fun `put over the rate limit returns 429`() =
        testApplication {
            application { module(newWiring(), testConfig, PutRateLimiter(maxPerWindow = 0)) }
            val response =
                client.put("/v1/users/me/progress/$puzzleId") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{}}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.TooManyRequests)
        }

    @Test
    fun `put when puzzle quota is exhausted returns 403`() {
        val fullRepo = InMemoryPuzzleProgressRepository()
        runBlocking {
            repeat(MAX_PUZZLES_PER_USER) {
                fullRepo.upsert(PuzzleProgress(userId, PuzzleId(UUID.randomUUID()), "{}", Instant.EPOCH), null)
            }
        }
        testApplication {
            application { module(newWiring(fullRepo), testConfig) }
            val response =
                client.put("/v1/users/me/progress/${UUID.randomUUID()}") {
                    cookie(SessionCookies.NAME, sessionId.value.toString())
                    header(HttpHeaders.ContentType, ContentType.Application.Json.toString())
                    setBody("{\"payload\":{}}")
                }
            assertThat(response.status).isEqualTo(HttpStatusCode.Forbidden)
        }
    }
}
