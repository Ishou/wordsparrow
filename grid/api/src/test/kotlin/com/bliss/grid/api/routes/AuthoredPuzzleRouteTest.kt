package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import com.bliss.grid.api.TestCorpus
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.FindPuzzleUseCase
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
import com.bliss.grid.domain.authoring.AuthorGridResult
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.bliss.grid.infrastructure.persistence.InMemoryAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintUsageRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryVerifyUsageRepository
import io.ktor.client.request.cookie
import io.ktor.client.request.delete
import io.ktor.client.request.get
import io.ktor.client.request.header
import io.ktor.client.request.post
import io.ktor.client.request.put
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
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

/** Wire-path tests for playing and owning a grid made from a player's own words (ADR-0132). */
class AuthoredPuzzleRouteTest {
    private val author = WhoAmI(UUID.randomUUID(), "Camille")
    private val stranger = WhoAmI(UUID.randomUUID(), "Mésange")
    private val puzzles = InMemoryPuzzleRepository()
    private val authored = InMemoryAuthoredPuzzleRepository()
    private val id = UUID.randomUUID()

    @BeforeEach
    fun storeOne() = store(id)

    private fun store(puzzleId: UUID) {
        val word = WordPlacement(Word(text = "OR", definition = "métal"), Position(Row(0), Column(0)), Direction.RIGHT)
        val grid = Grid.fromPlacements(width = 3, height = 1, placements = listOf(word))
        val puzzle =
            AuthoredPuzzle(
                puzzleId,
                author.userId,
                "Camille",
                listOf(AuthoredEntry("Or", "métal")),
                grid,
                Instant.parse("2026-12-29T15:30:00Z"),
            )
        kotlinx.coroutines.runBlocking {
            InMemoryHintWriteCoordinator().withUserLock(author.userId) { authored.create(it, puzzle) }
        }
    }

    private fun play(
        who: WhoAmI?,
        block: suspend ApplicationTestBuilder.() -> Unit,
    ) = testApplication {
        application {
            install(ContentNegotiation) { json(Json { explicitNulls = false }) }
            val verifier = FakeCookieVerifier(who)
            val hints = InMemoryHintUsageRepository()
            val verifyUsage = InMemoryVerifyUsageRepository()
            val coordinator = InMemoryHintWriteCoordinator()
            val validateWord = ValidateWordUseCase(puzzles)
            val custom = InMemoryCustomPuzzleRepository(puzzles)
            val generator = LoadOrGeneratePuzzleUseCase(puzzles, GeneratePuzzleUseCase(TestCorpus.load(), defaultPuzzleConstraints()))
            val find = FindPuzzleUseCase(puzzles, authored)
            routing {
                puzzles(
                    generator,
                    RevealCellHintUseCase(puzzles, hints),
                    ValidatePuzzleUseCase(find),
                    validateWord,
                    ResolveWordUseCase(puzzles),
                    VerifyGridUseCase(find, verifyUsage),
                    puzzles,
                    hints,
                    verifyUsage,
                    coordinator,
                    verifier,
                    findPuzzle = find,
                    wordValidateServiceToken = SERVICE_TOKEN,
                )
                authoredPuzzles(
                    CreateAuthoredPuzzleUseCase(
                        { AuthorGridResult.Built(party) },
                        authored,
                        coordinator,
                        GenerationSlots(),
                        newId = UUID::randomUUID,
                    ),
                    authored,
                    verifier,
                )
                customPuzzles(
                    CreateCustomPuzzleUseCase(generator, custom, coordinator, UUID::randomUUID),
                    CheckCustomWordUseCase(custom, validateWord),
                    ReadCustomSolutionUseCase(custom, puzzles),
                    custom,
                    verifier,
                )
            }
        }
        block()
    }

    private suspend fun ApplicationTestBuilder.postJson(
        action: String,
        body: String,
    ): HttpResponse =
        client.post("/v1/puzzles/$id/$action") {
            cookie("__Secure-ws_session", "c")
            header("X-Service-Token", SERVICE_TOKEN)
            header(HttpHeaders.ContentType, "application/json")
            setBody(body)
        }

    @Test
    fun `whoever has the link reads the grid with its author's name, and nothing keeps a copy`() =
        play(who = null) {
            val response = client.get("/v1/puzzles/$id")
            val body = response.bodyAsText()

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            assertThat(body).contains(""""authorName":"Camille"""")
            assertThat(body).doesNotContain(author.userId.toString())
            assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
        }

    /** Rows of the author's words, read as a client does: through the clues of the same answer. */
    private fun authorRows(puzzle: JsonObject): List<Int> {
        val rowById =
            puzzle.getValue("clues").jsonArray.map { it.jsonObject }.associate {
                it.getValue("id") to
                    it
                        .getValue("start")
                        .jsonObject
                        .getValue("row")
                        .jsonPrimitive.int
            }
        val ids =
            puzzle
                .getValue("authored")
                .jsonObject
                .getValue("authorClueIds")
                .jsonArray
        return ids.map(rowById::getValue)
    }

    @Test
    fun `the author and the players are told which clues are the author's, and no word`() =
        play(who = author.copy(capabilities = setOf("grilles:generate"))) {
            val created =
                client.post("/v1/puzzles/authored") {
                    cookie("__Secure-ws_session", "c")
                    header(HttpHeaders.ContentType, "application/json")
                    setBody(PARTY_ENTRIES)
                }
            val made = Json.parseToJsonElement(created.bodyAsText()).jsonObject
            val link = "/v1/puzzles/${made.getValue("id").jsonPrimitive.content}"
            val read = Json.parseToJsonElement(client.get(link).bodyAsText()).jsonObject

            for (answer in listOf(made, read)) {
                assertThat(authorRows(answer)).isEqualTo(listOf(0, 2, 3))
                assertThat(answer.getValue("authored").jsonObject.keys).isEqualTo(setOf("authorName", "authorClueIds"))
                val leaked = listOf("Léa", "LEA", "GALA", "Judo", "Dragon").filter { answer.toString().contains(it, ignoreCase = true) }
                assertThat(leaked).isEmpty()
            }
        }

    @Test
    fun `its players validate and verify it`() =
        play(who = stranger) {
            assertThat(postJson("validate", """{"filledCells":[$CELLS]}""").bodyAsText()).isEqualTo("""{"solved":true}""")
            assertThat(postJson("verify", """{"cells":[$CELLS]}""").bodyAsText()).contains(""""correct":true""")
        }

    @Test
    fun `nothing gives its answers away, not even to a service`() =
        play(who = author) {
            val refused =
                listOf(
                    postJson("check-word", """{"cells":[$CELLS]}"""),
                    postJson("validate-word", """{"cells":[$CELLS]}"""),
                    postJson("resolve-word", """{"clueText":"métal"}"""),
                    client.get("/v1/puzzles/custom/$id/solution") { cookie("__Secure-ws_session", "c") },
                )

            assertThat(refused.map { it.status }.toSet()).isEqualTo(setOf(HttpStatusCode.NotFound))
        }

    @Test
    fun `once erased its link is gone, and no service makes another grid of it`() {
        authored.remove(id, Instant.parse("2026-12-30T10:00:00Z"))
        play(who = null) {
            for (token in listOf("none", SERVICE_TOKEN)) {
                val response = client.get("/v1/puzzles/$id") { header("X-Service-Token", token) }
                assertThat(response.status).isEqualTo(HttpStatusCode.Gone)
                assertThat(response.bodyAsText()).contains("puzzle-removed")
            }
        }
    }

    @Test
    fun `no route open to players, to its author or to a service serves a removed grid`() {
        authored.remove(id, Instant.parse("2026-12-30T10:00:00Z"))
        play(who = author.copy(capabilities = setOf("hint"))) {
            val cells = """{"cells":[$CELLS]}"""
            val answers =
                listOf(
                    client.get("/v1/puzzles/$id") { header("X-Service-Token", SERVICE_TOKEN) },
                    postJson("validate", """{"filledCells":[$CELLS]}"""),
                    postJson("verify", cells),
                    postJson("hints", """{"row":0,"column":1,"direction":"across"}"""),
                    postJson("check-word", cells),
                    postJson("validate-word", cells),
                    postJson("resolve-word", """{"clueText":"métal"}"""),
                    client.get("/v1/puzzles/custom/$id/solution") { cookie("__Secure-ws_session", "c") },
                )

            assertThat(answers.map { it.status }).isEqualTo(listOf(HttpStatusCode.Gone) + List(7) { HttpStatusCode.NotFound })
            assertThat(answers.map { it.bodyAsText() }.filter { "métal" in it || "OR" in it }).isEmpty()
            assertThat(list().bodyAsText()).isEqualTo("""{"items":[],"nextCursor":null}""")
        }
    }

    @Test
    fun `the author erases a removed grid for good`() {
        val now = Instant.parse("2026-12-30T10:00:00Z")
        authored.remove(id, now)
        play(who = author) { assertThat(erase().status).isEqualTo(HttpStatusCode.NoContent) }
        assertThat(authored.restore(id, now)).isEqualTo(false)
    }

    @Test
    fun `the author lists and erases their grids without a subscription`() =
        play(who = author) {
            assertThat(list().bodyAsText()).contains(""""entries":[{"word":"Or","clue":"métal"}]""")
            assertThat(erase().status).isEqualTo(HttpStatusCode.NoContent)
            assertThat(erase().status).isEqualTo(HttpStatusCode.NotFound)
            assertThat(list().bodyAsText()).isEqualTo("""{"items":[],"nextCursor":null}""")
        }

    @Test
    fun `the cursor of a page opens the next one`() {
        store(UUID.randomUUID())
        play(who = author) {
            val first = Json.parseToJsonElement(list("?limit=1").bodyAsText()).jsonObject
            val cursor = first.getValue("nextCursor").jsonPrimitive.content
            val second = Json.parseToJsonElement(list("?limit=1&cursor=$cursor").bodyAsText()).jsonObject

            assertThat(second.getValue("items")).isNotEqualTo(first.getValue("items"))
            assertThat(second.getValue("nextCursor").toString()).isEqualTo("null")
        }
    }

    @Test
    fun `a malformed limit or cursor is a 400`() =
        play(who = author) {
            for (query in listOf("limit=0", "limit=101", "limit=x", "cursor=x", "cursor=eA", "cursor=eHx5")) {
                val response = list("?$query")
                assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
                assertThat(response.bodyAsText()).contains("invalid-query-parameter")
            }
        }

    @Test
    fun `nobody else erases it, and listing needs a session`() {
        play(who = stranger) { assertThat(erase().status).isEqualTo(HttpStatusCode.NotFound) }
        play(who = null) {
            assertThat(erase().status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(list().status).isEqualTo(HttpStatusCode.Unauthorized)
            assertThat(client.get("/v1/puzzles/$id").status).isEqualTo(HttpStatusCode.OK)
        }
    }

    @Test
    fun `the author names their grid without a subscription, and whoever has the link reads it`() =
        play(who = author) {
            assertThat(client.get("/v1/puzzles/$id").bodyAsText()).doesNotContain(NAME)

            for ((sent, stored) in listOf("  Pour ❤️\u202E Léa " to "Pour ❤️ Léa", "Pour Léo" to "Pour Léo")) {
                val response = rename(sent)
                assertThat(response.status).isEqualTo(HttpStatusCode.OK)
                assertThat(response.bodyAsText()).isEqualTo("""{"name":"$stored"}""")
                assertThat(list().bodyAsText()).contains(""""name":"$stored"""")
                assertThat(client.get("/v1/puzzles/$id").bodyAsText()).contains(""""name":"$stored"""")
            }

            assertThat(rename(" ").bodyAsText()).isEqualTo("{}")
            assertThat(list().bodyAsText()).doesNotContain(NAME)
            assertThat(client.get("/v1/puzzles/$id").bodyAsText()).doesNotContain(NAME)
        }

    @Test
    fun `a name too long or a body without one changes nothing`() =
        play(who = author) {
            rename("Léa")

            val tooLong = rename("🎂".repeat(41))
            assertThat(tooLong.status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(tooLong.bodyAsText()).contains("authored-name-too-long")
            for (body in listOf("", "{}", """{"name":null}""", "x")) {
                val response = putName(id, body)
                assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
                assertThat(response.bodyAsText()).contains("invalid-request-body")
            }
            assertThat(list().bodyAsText()).contains(""""name":"Léa"""")
        }

    @Test
    fun `naming the grid of someone else, an erased one or an unknown one is the same 404`() {
        val answers = mutableListOf<String>()
        play(who = stranger) { answers += listOf(rename("Léa"), putName(UUID.randomUUID(), """{"name":"Léa"}""")).map { it.answer() } }
        play(who = null) { assertThat(rename("Léa").status).isEqualTo(HttpStatusCode.Unauthorized) }
        play(who = author) {
            assertThat(list().bodyAsText()).doesNotContain(NAME)
            erase()
            answers += rename("Léa").answer()
        }

        assertThat(answers.toSet().size).isEqualTo(1)
        assertThat(answers.first()).contains("404")
    }

    /** Without the address asked for, which the answer repeats. */
    private suspend fun HttpResponse.answer(): String = "$status ${bodyAsText().replace(Regex("\"instance\":\"[^\"]*\""), "")}"

    private suspend fun ApplicationTestBuilder.rename(name: String) = putName(id, """{"name":"$name"}""")

    private suspend fun ApplicationTestBuilder.putName(
        puzzleId: UUID,
        body: String,
    ): HttpResponse =
        client.put("/v1/puzzles/authored/$puzzleId/name") {
            cookie("__Secure-ws_session", "c")
            header(HttpHeaders.ContentType, "application/json")
            setBody(body)
        }

    private suspend fun ApplicationTestBuilder.list(query: String = "") =
        client.get("/v1/puzzles/authored$query") { cookie("__Secure-ws_session", "c") }

    private suspend fun ApplicationTestBuilder.erase() = client.delete("/v1/puzzles/authored/$id") { cookie("__Secure-ws_session", "c") }

    private companion object {
        val party =
            listOf("LEA" to "La fêtée", "GALA" to "La fêtée", "JUDO" to "Sport", "DRAGON" to "Crache du feu")
                .mapIndexed { row, (letters, clue) -> WordPlacement(Word(letters, clue), Position(Row(row), Column(0)), Direction.RIGHT) }
                .let { Grid.fromPlacements(width = 7, height = 4, placements = it) }
        const val PARTY_ENTRIES =
            """{"entries":[{"word":"Dragon","clue":"Crache du feu"},{"word":"Léa","clue":"La fêtée"},{"word":"judo","clue":"Sport"}]}"""
        const val NAME = """"name":"""
        const val SERVICE_TOKEN = "service"
        const val CELLS = """{"row":0,"column":1,"letter":"O"},{"row":0,"column":2,"letter":"R"}"""
    }
}
