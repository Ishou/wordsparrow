package com.bliss.grid.api.routes

import assertk.assertFailure
import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNotEqualTo
import assertk.assertions.isNull
import assertk.assertions.messageContains
import com.bliss.grid.api.dto.DailySolutionDto
import com.bliss.grid.api.module
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.ReadSmallDailyUseCase
import com.bliss.grid.application.puzzle.StoredDailyPuzzle
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.bliss.grid.infrastructure.persistence.InMemoryHintUsageRepository
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryVerifyUsageRepository
import io.ktor.client.request.get
import io.ktor.client.request.header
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
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.UUID

class SmallDailyRouteTest {
    private val today = LocalDate.parse("2026-05-16")
    private val clock = Clock.fixed(Instant.parse("2026-05-16T23:59:59Z"), ZoneOffset.UTC)
    private val large = InMemoryPuzzleRepository()
    private val small = ReadsNoted(large.smallDailies())
    private val todayId = add(today, "ABCDE")

    private fun smallDailies(block: suspend ApplicationTestBuilder.() -> Unit) =
        testApplication {
            application {
                install(ContentNegotiation) { json(Json { explicitNulls = false }) }
                routing {
                    smallDaily(
                        small,
                        InMemoryHintUsageRepository(),
                        InMemoryVerifyUsageRepository(),
                        FakeCookieVerifier(WhoAmI(userId = UUID.randomUUID(), displayName = "joueur")),
                        clock = clock,
                    )
                }
            }
            block()
        }

    private suspend fun ApplicationTestBuilder.ask(
        query: String = "",
        vararg headers: Pair<String, String>,
    ) = client.get("/v1/puzzles/small-daily$query") { headers.forEach { (name, value) -> header(name, value) } }

    @Test
    fun `without a date, the one of the UTC day, with a title and no number`() =
        smallDailies {
            val body = ask().json()

            assertThat(body.getValue("id").jsonPrimitive.content).isEqualTo(todayId.toString())
            assertThat(body.getValue("title").jsonPrimitive.content).isEqualTo("Petite grille du jour")
            assertThat(body.getValue("difficulty").jsonPrimitive.content).isEqualTo("facile")
            assertThat(body["gridNumber"]).isNull()
        }

    @Test
    fun `a past date has its own grid`() =
        smallDailies {
            val past = add(today.minusDays(1), "FGHIJ")

            assertThat(
                ask("?date=2026-05-15")
                    .json()
                    .getValue("id")
                    .jsonPrimitive.content,
            ).isEqualTo(past.toString())
        }

    @Test
    fun `a coming day with or without a grid, a past day without one and a day before the first get the same refusal`() =
        smallDailies {
            add(today.plusDays(1), "FGHIJ")
            large.insertDaily(UUID.randomUUID(), today.minusDays(2), stored("FGHIJ"))

            val bodies =
                listOf("2026-05-17", "2026-05-18", "2026-05-14", "2025-12-31", "-999999999-01-01").map { date ->
                    val response = ask("?date=$date")
                    assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
                    assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("no-store")
                    // `instance` repeats the address that was asked.
                    JsonObject(response.json() - "instance")
                }

            assertThat(bodies.distinct()).hasSize(1)
            assertThat(small.reads).containsExactly(LocalDate.parse("2026-05-14"))
        }

    @Test
    fun `a malformed date is a 400`() =
        smallDailies {
            assertThat(ask("?date=hier").status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(ask("?date=").status).isEqualTo(HttpStatusCode.OK)
        }

    @Test
    fun `caches check again every time, and a corrected clue changes the tag`() =
        smallDailies {
            val first = ask()
            val tag = first.headers[HttpHeaders.ETag]!!
            assertThat(first.headers[HttpHeaders.CacheControl]).isEqualTo("public, no-cache")

            val same = ask("", HttpHeaders.IfNoneMatch to "W/$tag")
            assertThat(same.status).isEqualTo(HttpStatusCode.NotModified)
            assertThat(same.bodyAsText()).isEmpty()

            small.insertDaily(todayId, today, stored("ABCDE", clue = "corrected"))
            val corrected = ask("", HttpHeaders.IfNoneMatch to tag)
            assertThat(corrected.status).isEqualTo(HttpStatusCode.OK)
            assertThat(corrected.headers[HttpHeaders.ETag]).isNotEqualTo(tag)
        }

    @Test
    fun `an answer to a session is never kept`() =
        smallDailies {
            val response = ask("", HttpHeaders.Cookie to "$SESSION_COOKIE_NAME=x")

            assertThat(response.status).isEqualTo(HttpStatusCode.OK)
            assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("private, no-store")
            assertThat(response.headers[HttpHeaders.ETag]).isNull()
        }

    @Test
    fun `the solution is the one of the small grid, from the next day`() =
        smallDailies {
            val past = add(today.minusDays(1), "FGHIJ")
            large.insertDaily(UUID.randomUUID(), today.minusDays(1), stored("KLMNO"))

            val body = Json.decodeFromString<DailySolutionDto>(client.get("$SMALL_DAILY_SOLUTION_PATH?date=2026-05-15").bodyAsText())

            assertThat(body.puzzleId).isEqualTo(past.toString())
            assertThat(body.cells.joinToString("") { it.letter }).isEqualTo("FGHIJ")
            assertThat(client.get("$SMALL_DAILY_SOLUTION_PATH?date=$today").status).isEqualTo(HttpStatusCode.NotFound)
        }

    @Test
    fun `the server answers at both addresses and would not start with the large dailies there`() {
        testApplication {
            application { module() }

            assertThat(
                ask()
                    .json()
                    .getValue("title")
                    .jsonPrimitive.content,
            ).isEqualTo("Aucune petite grille disponible")
            assertThat(
                client
                    .get("$SMALL_DAILY_SOLUTION_PATH?date=2026-05-15")
                    .json()
                    .getValue("title")
                    .jsonPrimitive.content,
            ).isEqualTo("Solution indisponible")
        }
        assertFailure { ReadSmallDailyUseCase(large, clock) }.messageContains("never served as the small one")
    }

    private suspend fun HttpResponse.json(): JsonObject = Json.parseToJsonElement(bodyAsText()).jsonObject

    private fun add(
        date: LocalDate,
        text: String,
    ): UUID = UUID.randomUUID().also { small.insertDaily(it, date, stored(text)) }

    private class ReadsNoted(
        private val inner: PuzzleRepository,
    ) : PuzzleRepository by inner {
        val reads = mutableListOf<LocalDate>()

        override fun getCurrentForDate(date: LocalDate): StoredDailyPuzzle? {
            reads += date
            return inner.getCurrentForDate(date)
        }
    }

    private fun stored(
        text: String,
        clue: String = "test",
    ): StoredPuzzle {
        val word = Word(text = text, definition = clue)
        val placement = WordPlacement(word, Position(Row(0), Column(0)), Direction.RIGHT, word.clues.first())
        return StoredPuzzle(Grid.fromPlacements(6, 8, listOf(placement)), "Petite grille du jour", "fr", 3, Instant.EPOCH)
    }
}
