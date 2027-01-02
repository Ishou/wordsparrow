package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.containsExactly
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import com.bliss.grid.api.auth.SessionMiddleware
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.correction.CorrectClueInGridUseCase
import com.bliss.grid.application.correction.CorrectionPreview
import com.bliss.grid.application.correction.CorrectionPreviewQuery
import com.bliss.grid.application.correction.FindClueWordUseCase
import com.bliss.grid.application.correction.RecordCorrectionUseCase
import com.bliss.grid.application.correction.ReverseCorrectionUseCase
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.correction.ClueCorrection
import com.bliss.grid.domain.correction.ClueCorrections
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.bliss.grid.infrastructure.persistence.InMemoryCorrectionRepository
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryWordRepository
import io.ktor.client.request.cookie
import io.ktor.client.request.get
import io.ktor.client.request.headers
import io.ktor.client.request.post
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.Test
import java.time.Instant
import java.util.UUID

class CorrectionInGridRouteTest {
    private val userId = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6d")
    private val puzzleId = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6e")
    private val corrections = InMemoryCorrectionRepository()

    // Counts one free grid per clue and word, so the sum tells which texts were asked for.
    private val previews = mutableListOf<Pair<String, String?>>()
    private val previewQuery =
        object : CorrectionPreviewQuery {
            override fun preview(
                oldClueText: String,
                wordText: String?,
            ): CorrectionPreview {
                previews += oldClueText to wordText
                return CorrectionPreview(affectedDailies = 0, affectedSolo = 1)
            }
        }

    private fun ApplicationTestBuilder.mount(
        aileClue: String = "membre du vol",
        capabilities: Set<String> = setOf("admin:signalements"),
    ) {
        val puzzles = InMemoryPuzzleRepository()
        val grid =
            Grid.fromPlacements(
                width = 5,
                height = 5,
                placements =
                    listOf(
                        WordPlacement(Word("PAIN", "se mange"), Position(Row(1), Column(0)), Direction.RIGHT),
                        WordPlacement(Word("AILE", aileClue), Position(Row(0), Column(2)), Direction.DOWN),
                    ),
            )
        puzzles.getOrCompute(puzzleId) { StoredPuzzle(grid, "T", "fr", hintsAllowed = 3, createdAt = Instant.EPOCH) }
        val record = RecordCorrectionUseCase(corrections, InMemoryWordRepository(emptyList()))
        val clueWords = FindClueWordUseCase(puzzles) { corrections.active() }
        val inGrid = CorrectClueInGridUseCase(clueWords, record, previewQuery)
        val reverse = ReverseCorrectionUseCase(corrections, clueWords)
        application {
            install(ContentNegotiation) { json(Json { explicitNulls = false }) }
            install(SessionMiddleware) { verify = { WhoAmI(userId, "Mainteneuse", capabilities) } }
            routing {
                corrections(record, corrections, inGrid)
                correctionPreview(previewQuery, inGrid)
                correctionReverse(reverse::execute)
            }
        }
    }

    private suspend fun ApplicationTestBuilder.send(
        path: String,
        body: String,
    ): HttpResponse =
        client.post(path) {
            cookie("__Secure-ws_session", "session")
            headers { append(HttpHeaders.ContentType, ContentType.Application.Json.toString()) }
            setBody(body)
        }

    private suspend fun ApplicationTestBuilder.correct(
        clue: String = "se mange",
        newClue: String = "sort du four",
        grid: Any = puzzleId,
    ) = send("/v1/corrections", """{"kind":"replace","oldClueText":"$clue","newClueText":"$newClue","puzzleId":"$grid"}""")

    private suspend fun ApplicationTestBuilder.preview(clue: String) =
        client.get("/v1/corrections/preview") {
            cookie("__Secure-ws_session", "session")
            url.parameters.append("oldClueText", clue)
            url.parameters.append("puzzleId", puzzleId.toString())
        }

    @Test
    fun `another word with the same clue does not change`() =
        testApplication {
            mount()

            assertThat(correct().status).isEqualTo(HttpStatusCode.Accepted)

            val history = ClueCorrections(corrections.active())
            assertThat(
                history
                    .applyTo(Word("PAIN", "se mange"))!!
                    .clues
                    .single()
                    .text,
            ).isEqualTo("sort du four")
            assertThat(
                history
                    .applyTo(Word("RIZ", "se mange"))!!
                    .clues
                    .single()
                    .text,
            ).isEqualTo("se mange")
        }

    @Test
    fun `no answer contains the word`() =
        testApplication {
            mount()

            val answers = mutableListOf(preview("se mange"), correct())
            answers += correct()
            answers += correct(clue = "absente")
            answers += preview("absente")
            answers += send("/v1/corrections/reverse", """{"oldClueText":"se mange","puzzleId":"$puzzleId"}""")

            assertThat(answers.map { it.status.value }).containsExactly(200, 202, 409, 404, 404, 200)
            for (answer in answers) assertThat(answer.bodyAsText().uppercase()).doesNotContain("PAIN")
        }

    @Test
    fun `a clue that is not on the grid, or a grid that does not exist, writes nothing`() =
        testApplication {
            mount()

            for (answer in listOf(correct(clue = "absente"), correct(grid = UUID.randomUUID()))) {
                assertThat(answer.status).isEqualTo(HttpStatusCode.NotFound)
                assertThat(answer.bodyAsText()).contains("clue-not-on-puzzle")
            }
            assertThat(corrections.active()).isEmpty()
        }

    @Test
    fun `a clue on two words of the grid writes nothing`() =
        testApplication {
            mount(aileClue = "se mange")

            for (answer in listOf(correct(), preview("se mange"))) {
                assertThat(answer.status).isEqualTo(HttpStatusCode.Conflict)
                assertThat(answer.bodyAsText()).contains("clue-on-several-words")
            }
            assertThat(corrections.active()).isEmpty()
        }

    @Test
    fun `a clue corrected since the screen was loaded writes nothing more`() =
        testApplication {
            mount()
            correct()

            val again = correct(newClue = "autre idee")

            assertThat(again.status).isEqualTo(HttpStatusCode.Conflict)
            assertThat(again.bodyAsText()).contains("clue-already-corrected")
            assertThat(corrections.active().map { it.newClueText }).containsExactly("sort du four")
        }

    @Test
    fun `a second correction follows the first one before the grid is patched, and its preview counts that grid`() =
        testApplication {
            mount()
            correct()

            val counted = preview("sort du four")
            val second = correct(clue = "sort du four", newClue = "au petit dejeuner")

            assertThat(counted.bodyAsText()).contains("\"affectedSolo\":2")
            assertThat(previews).containsExactly("sort du four" to "PAIN", "se mange" to "PAIN")
            assertThat(second.status).isEqualTo(HttpStatusCode.Accepted)
            val corrected = ClueCorrections(corrections.active()).applyTo(Word("PAIN", "se mange"))!!
            assertThat(corrected.clues.single().text).isEqualTo("au petit dejeuner")
        }

    @Test
    fun `the history reverses the correction from the grid of the report`() =
        testApplication {
            mount()
            corrections.record(ClueCorrection(ClueCorrection.Kind.REPLACE, "se mange", "RIZ", "grain blanc"), userId)
            correct()

            val answer = send("/v1/corrections/reverse", """{"oldClueText":"se mange","puzzleId":"$puzzleId"}""")

            assertThat(answer.bodyAsText()).contains("\"reversedKind\":\"replace\"")
            val history = ClueCorrections(corrections.active())
            assertThat(
                history
                    .applyTo(Word("PAIN", "se mange"))!!
                    .clues
                    .single()
                    .text,
            ).isEqualTo("se mange")
            assertThat(
                history
                    .applyTo(Word("RIZ", "se mange"))!!
                    .clues
                    .single()
                    .text,
            ).isEqualTo("grain blanc")
        }

    @Test
    fun `a grid id that is not a UUID is refused`() =
        testApplication {
            mount()

            assertThat(correct(grid = "abc").status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(send("/v1/corrections/reverse", """{"oldClueText":"se mange","puzzleId":"abc"}""").status)
                .isEqualTo(HttpStatusCode.BadRequest)
        }

    @Test
    fun `a correction with neither word nor grid is refused, since it would touch every word with this clue`() =
        testApplication {
            mount()

            val sent = send("/v1/corrections", """{"kind":"replace","oldClueText":"se mange","newClueText":"sort du four"}""")
            val counted = client.get("/v1/corrections/preview?oldClueText=se%20mange") { cookie("__Secure-ws_session", "session") }

            for (answer in listOf(sent, counted)) {
                assertThat(answer.status).isEqualTo(HttpStatusCode.BadRequest)
                assertThat(answer.bodyAsText()).contains("invalid-correction")
            }
            assertThat(corrections.active()).isEmpty()
        }

    @Test
    fun `without the capability the grid is not even read`() =
        testApplication {
            mount(capabilities = emptySet())

            assertThat(correct(clue = "absente").status).isEqualTo(HttpStatusCode.Forbidden)
            assertThat(preview("absente").status).isEqualTo(HttpStatusCode.Forbidden)
        }
}
