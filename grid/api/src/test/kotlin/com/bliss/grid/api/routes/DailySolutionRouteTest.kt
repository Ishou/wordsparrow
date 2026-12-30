package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.containsExactly
import assertk.assertions.hasSize
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import assertk.assertions.isNull
import assertk.assertions.startsWith
import com.bliss.grid.api.dto.DailySolutionDto
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.ReadDailySolutionUseCase
import com.bliss.grid.application.puzzle.StoredDailyPuzzle
import com.bliss.grid.application.puzzle.StoredPuzzle
import com.bliss.grid.domain.model.Column
import com.bliss.grid.domain.model.Direction
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.Position
import com.bliss.grid.domain.model.Row
import com.bliss.grid.domain.model.Word
import com.bliss.grid.domain.model.WordPlacement
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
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
import org.junit.jupiter.api.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.ZoneOffset
import java.util.UUID

class DailySolutionRouteTest {
    private val day = LocalDate.parse("2026-05-15")
    private val puzzleId = UUID.fromString("0190e3a4-7a2c-7c9e-8f1a-9b2d3e4f5a6c")
    private val clock = SettableClock(Instant.parse("2026-05-16T12:00:00Z"))
    private val puzzles = ReadsNoted(InMemoryPuzzleRepository().apply { insertDaily(puzzleId, day, stored("ABCDE")) })

    private fun solutions(block: suspend ApplicationTestBuilder.() -> Unit) =
        testApplication {
            application {
                install(ContentNegotiation) { json() }
                routing { dailySolution(ReadDailySolutionUseCase(puzzles, clock)) }
            }
            block()
        }

    private suspend fun ApplicationTestBuilder.ask(
        date: Any,
        ifNoneMatch: String? = null,
    ) = client.get("/v1/puzzles/daily/solution?date=$date") { ifNoneMatch?.let { header(HttpHeaders.IfNoneMatch, it) } }

    @Test
    fun `closed until the last instant of the UTC day, open at midnight`() =
        solutions {
            clock.now = Instant.parse("2026-05-15T23:59:59Z")
            assertRefused(ask(day))
            clock.now = Instant.parse("2026-05-15T23:59:59.999Z")
            assertRefused(ask(day))
            assertThat(puzzles.reads).isEmpty()

            clock.now = Instant.parse("2026-05-16T00:00:00Z")
            assertThat(ask(day).status).isEqualTo(HttpStatusCode.OK)
        }

    @Test
    fun `a server set to another time zone still changes day at midnight UTC`() =
        solutions {
            clock.zoneOfServer = ZoneId.of("Pacific/Auckland")
            clock.now = Instant.parse("2026-05-15T23:59:59Z")

            assertRefused(ask(day))
        }

    @Test
    fun `the date is checked before If-None-Match`() =
        solutions {
            clock.now = Instant.parse("2026-05-15T23:59:59Z")

            assertRefused(ask(day, ifNoneMatch = "\"$puzzleId\""))
            assertThat(puzzles.reads).isEmpty()
        }

    @Test
    fun `sends every letter row by row, for caches that check again`() =
        solutions {
            val response = ask(day)

            assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("public, no-cache")
            assertThat(response.headers[HttpHeaders.ETag]).isEqualTo("\"$puzzleId\"")
            assertThat(response.headers["X-Robots-Tag"]).isEqualTo("noindex")
            val body = Json.decodeFromString<DailySolutionDto>(response.bodyAsText())
            assertThat(body.puzzleId).isEqualTo(puzzleId.toString())
            assertThat(body.date).isEqualTo("2026-05-15")
            assertThat(body.cells.map { "${it.row},${it.column}=${it.letter}" })
                .containsExactly("0,1=A", "0,2=B", "0,3=C", "0,4=D", "0,5=E")
        }

    @Test
    fun `today, a coming day with or without a grid, a past day without one and a day before the first get the same refusal`() =
        solutions {
            clock.now = Instant.parse("2026-05-16T00:00:00Z")
            puzzles.insertDaily(UUID.randomUUID(), LocalDate.parse("2026-05-17"), stored("FGHIJ"))

            val bodies =
                listOf("2026-05-16", "2026-05-17", "2026-05-18", "2026-05-14", "2025-12-31", "-999999999-01-01").map { date ->
                    val response = ask(date)
                    assertRefused(response)
                    // `instance` repeats the address that was asked.
                    JsonObject(Json.parseToJsonElement(response.bodyAsText()).jsonObject - "instance")
                }

            assertThat(bodies.distinct()).hasSize(1)
            assertThat(puzzles.reads).containsExactly(LocalDate.parse("2026-05-14"))
        }

    @Test
    fun `shows the grid that replaced another one`() =
        solutions {
            val newId = UUID.randomUUID()
            puzzles.insertDaily(newId, day, stored("FGHIJ"))

            val body = Json.decodeFromString<DailySolutionDto>(ask(day).bodyAsText())

            assertThat(body.puzzleId).isEqualTo(newId.toString())
            assertThat(body.cells.joinToString("") { it.letter }).isEqualTo("FGHIJ")
        }

    @Test
    fun `answers 304 to a client that holds the current solution`() =
        solutions {
            val response = ask(day, ifNoneMatch = "W/\"$puzzleId\"")

            assertThat(response.status).isEqualTo(HttpStatusCode.NotModified)
            assertThat(response.bodyAsText()).isEmpty()
        }

    @Test
    fun `a missing or malformed date is a 400 that no cache keeps`() =
        solutions {
            for (query in listOf("", "?date=", "?date=hier", "?date=2026-02-30")) {
                val response = client.get("/v1/puzzles/daily/solution$query")

                assertThat(response.status).isEqualTo(HttpStatusCode.BadRequest)
                assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("no-store")
            }
        }

    private fun assertRefused(response: HttpResponse) {
        assertThat(response.status).isEqualTo(HttpStatusCode.NotFound)
        assertThat(response.headers[HttpHeaders.CacheControl]).isEqualTo("no-store")
        assertThat(response.headers[HttpHeaders.ETag]).isNull()
        assertThat(response.headers[HttpHeaders.ContentType]!!).startsWith("application/problem+json")
    }

    private class SettableClock(
        var now: Instant,
        var zoneOfServer: ZoneId = ZoneOffset.UTC,
    ) : Clock() {
        override fun instant(): Instant = now

        override fun getZone(): ZoneId = zoneOfServer

        override fun withZone(zone: ZoneId): Clock = SettableClock(now, zone)
    }

    private class ReadsNoted(
        private val inner: PuzzleRepository,
    ) : PuzzleRepository by inner {
        val reads = mutableListOf<LocalDate>()

        override fun getCurrentForDate(date: LocalDate): StoredDailyPuzzle? {
            reads += date
            return inner.getCurrentForDate(date)
        }
    }

    private fun stored(text: String): StoredPuzzle {
        val word = Word(text = text, definition = "test")
        val placement = WordPlacement(word, Position(Row(0), Column(0)), Direction.RIGHT, word.clues.first())
        return StoredPuzzle(Grid.fromPlacements(6, 6, listOf(placement)), "t", "fr", 3, Instant.parse("2026-05-13T00:00:00Z"))
    }
}
