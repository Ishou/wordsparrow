package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactlyInAnyOrder
import assertk.assertions.doesNotContain
import assertk.assertions.hasSize
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import com.bliss.grid.api.TestCorpus
import com.bliss.grid.api.dto.CustomPuzzleSolutionDto
import com.bliss.grid.api.dto.RevealedCellDto
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.GeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.application.puzzle.LoadOrGeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.ReadCustomSolutionUseCase
import com.bliss.grid.application.puzzle.ResolveWordUseCase
import com.bliss.grid.application.puzzle.RevealCellHintUseCase
import com.bliss.grid.application.puzzle.ValidatePuzzleUseCase
import com.bliss.grid.application.puzzle.ValidateWordUseCase
import com.bliss.grid.application.puzzle.VerifyGridUseCase
import com.bliss.grid.application.puzzle.defaultPuzzleConstraints
import com.bliss.grid.domain.model.LetterCell
import com.bliss.grid.infrastructure.persistence.InMemoryCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintUsageRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryVerifyUsageRepository
import io.ktor.client.request.cookie
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.launch
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.LocalDate
import java.util.UUID
import kotlin.time.Duration.Companion.milliseconds

/** Wire-path tests for custom solo grids (ADR-0128). */
class CustomPuzzleRouteTest {
    private val userId = UUID.randomUUID()
    private val otherUserId = UUID.randomUUID()
    private val puzzles = InMemoryPuzzleRepository()
    private val custom = InMemoryCustomPuzzleRepository(puzzles)
    private val subscriber = WhoAmI(userId, "Colibri", setOf("grilles:generate"))
    private val formerSubscriber = WhoAmI(userId, "Colibri", setOf("hint"))
    private val otherSubscriber = WhoAmI(otherUserId, "Mesange", setOf("grilles:generate"))

    private fun ApplicationTestBuilder.mount(
        who: WhoAmI?,
        slots: GenerationSlots = GenerationSlots(),
    ) {
        application {
            install(ContentNegotiation) { json(Json { explicitNulls = false }) }
            val verifier = FakeCookieVerifier(who)
            val coordinator = InMemoryHintWriteCoordinator()
            val hints = InMemoryHintUsageRepository()
            val verifyUsage = InMemoryVerifyUsageRepository()
            val validateWord = ValidateWordUseCase(puzzles)
            val generator = LoadOrGeneratePuzzleUseCase(puzzles, GeneratePuzzleUseCase(TestCorpus.load(), defaultPuzzleConstraints()))
            routing {
                puzzles(
                    generator,
                    RevealCellHintUseCase(puzzles, hints),
                    ValidatePuzzleUseCase(puzzles),
                    validateWord,
                    ResolveWordUseCase(puzzles),
                    VerifyGridUseCase(puzzles, verifyUsage),
                    puzzles,
                    hints,
                    verifyUsage,
                    coordinator,
                    verifier,
                    customPuzzles = custom,
                )
                customPuzzles(
                    CreateCustomPuzzleUseCase(generator, custom, coordinator, UUID::randomUUID, slots),
                    CheckCustomWordUseCase(custom, validateWord),
                    ReadCustomSolutionUseCase(custom, puzzles),
                    custom,
                    verifier,
                )
            }
        }
    }

    private suspend fun ApplicationTestBuilder.postJson(
        path: String,
        body: String,
    ): HttpResponse =
        client.post(path) {
            cookie("__Secure-ws_session", "c")
            header(HttpHeaders.ContentType, "application/json")
            setBody(body)
        }

    private suspend fun ApplicationTestBuilder.create(confirmWords: Boolean = true): JsonObject {
        val response = postJson("/v1/puzzles/custom", """{"width":7,"height":7,"confirmWords":$confirmWords}""")
        assertThat(response.status).isEqualTo(HttpStatusCode.Created)
        return Json.parseToJsonElement(response.bodyAsText()).jsonObject
    }

    private val JsonObject.id get() = getValue("id").jsonPrimitive.content

    private fun firstWord(id: String): String =
        puzzles
            .get(UUID.fromString(id))!!
            .grid.placements
            .first()
            .letterPositions()
            .joinToString(",", """{"cells":[""", "]}") { (at, letter) ->
                """{"row":${at.row.value},"column":${at.column.value},"letter":"$letter"}"""
            }

    @Test
    fun `a subscriber gets a grid of the requested size that reads back with its setting`() =
        testApplication {
            mount(subscriber)
            val created = create(confirmWords = true)
            assertThat(created.getValue("width").toString()).isEqualTo("7")

            val reread = Json.parseToJsonElement(client.get("/v1/puzzles/${created.id}").bodyAsText()).jsonObject
            assertThat(reread["custom"].toString()).isEqualTo("""{"confirmWords":true}""")
        }

    @Test
    fun `creating needs a session and the capability`() {
        for ((who, expected) in listOf(null to HttpStatusCode.Unauthorized, formerSubscriber to HttpStatusCode.Forbidden)) {
            testApplication {
                mount(who)
                val response = postJson("/v1/puzzles/custom", """{"width":7,"height":7,"confirmWords":true}""")
                assertThat(response.status).isEqualTo(expected)
            }
        }
        assertThat(custom.listByOwner(userId, 10)).hasSize(0)
    }

    @Test
    fun `a server that has no place left says when to come back`() =
        testApplication {
            val slots = GenerationSlots(atOnce = 1, maxWait = 1.milliseconds)
            val running =
                CoroutineScope(
                    Dispatchers.Unconfined,
                ).launch { slots.withSlot(UUID.randomUUID(), refused = {}) { awaitCancellation() } }
            mount(subscriber, slots)
            val response = postJson("/v1/puzzles/custom", """{"width":7,"height":7,"confirmWords":true}""")

            assertThat(response.status).isEqualTo(HttpStatusCode.ServiceUnavailable)
            assertThat(response.headers[HttpHeaders.RetryAfter]).isEqualTo("20")
            assertThat(response.bodyAsText()).contains("generation-busy")
            running.cancel()
        }

    @Test
    fun `a size out of range or an unreadable body is a 400`() =
        testApplication {
            mount(subscriber)
            for (body in listOf("""{"width":4,"height":7,"confirmWords":true}""", """{"width":7}""", "nope")) {
                assertThat(postJson("/v1/puzzles/custom", body).status).isEqualTo(HttpStatusCode.BadRequest)
            }
        }

    @Test
    fun `a former subscriber still lists, reads and gets words confirmed on started grids`() {
        var id = ""
        testApplication {
            mount(subscriber)
            id = create().id
        }
        testApplication {
            mount(formerSubscriber)
            val list = client.get("/v1/puzzles/custom") { cookie("__Secure-ws_session", "c") }
            val items =
                Json
                    .parseToJsonElement(list.bodyAsText())
                    .jsonObject
                    .getValue("items")
                    .jsonArray
            assertThat(items.map { it.jsonObject.id }).isEqualTo(listOf(id))
            assertThat(postJson("/v1/puzzles/$id/check-word", firstWord(id)).bodyAsText()).isEqualTo("""{"correct":true}""")
        }
    }

    @Test
    fun `check-word refuses a grid without confirmation and any ordinary grid with the same 404`() =
        testApplication {
            mount(subscriber)
            val silent = create(confirmWords = false).id
            val ordinary = UUID.randomUUID()
            puzzles.getOrCompute(ordinary) { puzzles.get(UUID.fromString(silent)) }

            for (id in listOf(silent, ordinary.toString())) {
                val response = postJson("/v1/puzzles/$id/check-word", firstWord(id))
                assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
                assertThat(response.bodyAsText()).contains("puzzle-not-found")
                assertThat(response.bodyAsText()).doesNotContain("correct")
            }
            assertThat(Json.parseToJsonElement(client.getPuzzleAsGame("$ordinary").bodyAsText()).jsonObject["custom"]).isNull()
        }

    @Test
    fun `check-word refuses a caller who is not the grid owner with the same 404`() {
        var id = ""
        testApplication {
            mount(subscriber)
            id = create().id
        }
        testApplication {
            mount(otherSubscriber)
            val response = postJson("/v1/puzzles/$id/check-word", firstWord(id))
            assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
            assertThat(response.bodyAsText()).contains("puzzle-not-found")
            assertThat(response.bodyAsText()).doesNotContain("correct")
        }
    }

    @Test
    fun `check-word needs a session`() =
        testApplication {
            mount(null)
            assertThat(postJson("/v1/puzzles/${UUID.randomUUID()}/check-word", """{"cells":[]}""").status)
                .isEqualTo(HttpStatusCode.Unauthorized)
        }

    @Test
    fun `the owner reads every letter, with or without word confirmation, and still does once the subscription ended`() {
        for (confirmWords in listOf(true, false)) {
            var id = ""
            testApplication {
                mount(subscriber)
                id = create(confirmWords).id
            }
            for (owner in listOf(subscriber, formerSubscriber)) {
                testApplication {
                    mount(owner)
                    val response = solution(id)

                    assertThat(response.status).isEqualTo(HttpStatusCode.OK)
                    assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
                    val body = Json.decodeFromString<CustomPuzzleSolutionDto>(response.bodyAsText())
                    assertThat(body.puzzleId).isEqualTo(id)
                    val grid = puzzles.get(UUID.fromString(id))!!.grid
                    val letters =
                        grid.cells.mapNotNull { (at, cell) ->
                            (cell as? LetterCell)?.let { RevealedCellDto(at.row.value, at.column.value, it.letter.toString()) }
                        }
                    assertThat(body.cells).containsExactlyInAnyOrder(*letters.toTypedArray())
                }
            }
        }
    }

    @Test
    fun `the solution of any other grid gets the refusal of an unknown id`() {
        val daily = UUID.randomUUID()
        val ofAGame = UUID.randomUUID()
        var ofSomeoneElse = ""
        testApplication {
            mount(otherSubscriber)
            ofSomeoneElse = create().id
        }
        val stored = puzzles.get(UUID.fromString(ofSomeoneElse))!!
        puzzles.insertDaily(daily, LocalDate.parse("2027-01-02"), stored)
        puzzles.getOrCompute(ofAGame) { stored }
        testApplication {
            mount(subscriber)
            val refusals =
                listOf(ofSomeoneElse, "$daily", "$ofAGame", "${UUID.randomUUID()}").map { id ->
                    val response = solution(id)
                    assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
                    assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
                    // `instance` repeats the address that was asked.
                    JsonObject(Json.parseToJsonElement(response.bodyAsText()).jsonObject - "instance").toString()
                }
            assertThat(refusals.distinct()).hasSize(1)
            assertThat(refusals.first()).contains("puzzle-not-found")
            assertThat(solution("pas-un-id").status).isEqualTo(HttpStatusCode.BadRequest)
        }
    }

    @Test
    fun `a guest gets the same refusal for a solution whatever the id`() {
        var id = ""
        testApplication {
            mount(subscriber)
            id = create().id
        }
        testApplication {
            mount(null)
            for (asked in listOf(id, "${UUID.randomUUID()}", "pas-un-id")) {
                val response = solution(asked)
                assertThat(response.status).isEqualTo(HttpStatusCode.Unauthorized)
                assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
            }
        }
    }

    private suspend fun ApplicationTestBuilder.solution(id: String): HttpResponse =
        client.get("/v1/puzzles/custom/$id/solution") { cookie("__Secure-ws_session", "c") }
}
