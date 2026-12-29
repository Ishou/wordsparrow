package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEqualTo
import com.bliss.grid.api.TestCorpus
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.FindPuzzleUseCase
import com.bliss.grid.application.puzzle.GeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.LoadOrGeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.ResolveWordUseCase
import com.bliss.grid.application.puzzle.RevealCellHintUseCase
import com.bliss.grid.application.puzzle.ValidatePuzzleUseCase
import com.bliss.grid.application.puzzle.ValidateWordUseCase
import com.bliss.grid.application.puzzle.VerifyGridUseCase
import com.bliss.grid.application.puzzle.defaultPuzzleConstraints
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
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject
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
    fun store() {
        val word = WordPlacement(Word(text = "OR", definition = "métal"), Position(Row(0), Column(0)), Direction.RIGHT)
        val grid = Grid.fromPlacements(width = 3, height = 1, placements = listOf(word))
        val puzzle =
            AuthoredPuzzle(id, author.userId, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, Instant.parse("2026-12-29T15:30:00Z"))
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
                customPuzzles(
                    CreateCustomPuzzleUseCase(generator, custom, coordinator, UUID::randomUUID),
                    CheckCustomWordUseCase(custom, validateWord),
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
            assertThat(Json.parseToJsonElement(body).jsonObject["authored"].toString()).isEqualTo("""{"authorName":"Camille"}""")
            assertThat(body).doesNotContain(author.userId.toString())
            assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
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

    private companion object {
        const val SERVICE_TOKEN = "service"
        const val CELLS = """{"row":0,"column":1,"letter":"O"},{"row":0,"column":2,"letter":"R"}"""
    }
}
