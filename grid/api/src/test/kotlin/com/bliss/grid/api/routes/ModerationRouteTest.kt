package com.bliss.grid.api.routes

import assertk.assertThat
import assertk.assertions.contains
import assertk.assertions.doesNotContain
import assertk.assertions.isEmpty
import assertk.assertions.isEqualTo
import ch.qos.logback.classic.Logger
import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.core.read.ListAppender
import com.bliss.grid.api.auth.SessionMiddleware
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.AuthoredEntry
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.KEPT_AFTER_REMOVAL
import com.bliss.grid.domain.authoring.AuthoredGridName
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.infrastructure.persistence.InMemoryAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleReportRepository
import io.ktor.client.request.cookie
import io.ktor.client.request.header
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.bodyAsText
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.install
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.routing.routing
import io.ktor.server.testing.ApplicationTestBuilder
import io.ktor.server.testing.testApplication
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.json.Json
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.UUID

/** Wire-path tests for reporting and moderating player-made grids (ADR-0132 §4). */
class ModerationRouteTest {
    private val maintainer = WhoAmI(UUID.randomUUID(), "M", setOf("admin:signalements"))
    private val authored = InMemoryAuthoredPuzzleRepository()
    private val reports = InMemoryPuzzleReportRepository(authored)
    private val id = UUID.randomUUID()
    private val author = UUID.randomUUID()

    @BeforeEach
    fun store() =
        runBlocking {
            val grid = Grid.fromPlacements(3, 3, emptyList())
            val puzzle = AuthoredPuzzle(id, author, "Camille", listOf(AuthoredEntry("Or", "métal")), grid, NOW.minusSeconds(60))
            InMemoryHintWriteCoordinator().withUserLock(puzzle.ownerId) { authored.create(it, puzzle) }
        }

    private fun serve(
        who: WhoAmI? = maintainer,
        block: suspend ApplicationTestBuilder.() -> Unit,
    ) = testApplication {
        application {
            install(ContentNegotiation) { json(Json { explicitNulls = false }) }
            install(SessionMiddleware) { verify = { who } }
            routing { puzzleModeration(authored, reports, ReportRateLimiter(maxPerWindow = 3), Clock.fixed(NOW, ZoneOffset.UTC)) }
        }
        block()
    }

    private suspend fun ApplicationTestBuilder.call(
        method: HttpMethod,
        path: String,
        body: String? = null,
        address: String = "192.0.2.1",
        contentType: String = "application/json",
    ): Pair<HttpStatusCode, String> {
        val response =
            client.request("/v1$path") {
                this.method = method
                cookie("__Secure-ws_session", "c")
                header("X-Real-IP", address)
                if (body != null) {
                    header(HttpHeaders.ContentType, contentType)
                    setBody(body)
                }
            }
        return response.status to response.bodyAsText()
    }

    private suspend fun ApplicationTestBuilder.report(
        puzzleId: UUID = id,
        reason: String = "insult",
        address: String = "192.0.2.1",
    ) = call(HttpMethod.Post, "/puzzles/$puzzleId/report", """{"reason":"$reason"}""", address)

    @Test
    fun `anyone reports, and the answer does not tell whether the grid exists`() =
        serve(who = null) {
            assertThat(report()).isEqualTo(HttpStatusCode.NoContent to "")
            assertThat(report(UUID.randomUUID())).isEqualTo(HttpStatusCode.NoContent to "")
            assertThat(reports.listOpen(10).single().puzzleId).isEqualTo(id)
        }

    @Test
    fun `an unknown reason is a 400 that does not repeat it`() =
        serve(who = null) {
            val (status, body) = report(reason = "Camille est nulle")

            assertThat(status).isEqualTo(HttpStatusCode.BadRequest)
            assertThat(body).contains("invalid-request-body")
            assertThat(body).doesNotContain("nulle")
        }

    @Test
    fun `a report without a JSON body is a 400`() =
        serve(who = null) {
            val path = "/puzzles/$id/report"
            val answers =
                listOf(
                    call(HttpMethod.Post, path),
                    call(HttpMethod.Post, path, body = ""),
                    call(HttpMethod.Post, path, body = "insult", contentType = "text/plain"),
                )

            assertThat(answers.map { it.first }).isEqualTo(List(3) { HttpStatusCode.BadRequest })
            assertThat(answers.count { "invalid-request-body" in it.second }).isEqualTo(3)
        }

    @Test
    fun `one address sends only so many reports, and does not silence the others`() =
        serve(who = null) {
            repeat(3) { report() }

            assertThat(report().first).isEqualTo(HttpStatusCode.TooManyRequests)
            assertThat(report(address = "192.0.2.2").first).isEqualTo(HttpStatusCode.NoContent)
        }

    @Test
    fun `an address may report again in the next window`() {
        var now = 0L
        val limiter = ReportRateLimiter(maxPerWindow = 1, windowMs = 100) { now }

        assertThat(List(2) { limiter.allow("a") }).isEqualTo(listOf(true, false))
        now = 100
        assertThat(limiter.allow("a")).isEqualTo(true)
    }

    @Test
    fun `the log line behind the alert carries the id and none of the text`() {
        val logger = LoggerFactory.getLogger("com.bliss.grid.api.routes.ModerationRoute") as Logger
        val lines = ListAppender<ILoggingEvent>().apply { start() }
        logger.addAppender(lines)
        try {
            serve(who = null) {
                report()
                report(UUID.randomUUID())
            }
        } finally {
            logger.detachAppender(lines)
        }

        assertThat(lines.list.map { it.formattedMessage }).isEqualTo(listOf("event=authored_puzzle_reported puzzle_id=$id reason=INSULT"))
    }

    @Test
    fun `the maintainer lists the reported grids, then reads one`() =
        serve {
            report()
            report(reason = "other")

            assertThat(call(HttpMethod.Get, "/moderation/puzzles").second).isEqualTo(
                """{"items":[{"id":"$id","authorName":"Camille","reports":[{"reason":"insult","count":1},{"reason":"other","count":1}],""" +
                    """"lastReportedAt":"2026-12-30T10:00:00Z","createdAt":"2026-12-30T09:59:00Z"}],"nextCursor":null}""",
            )
            assertThat(call(HttpMethod.Get, "/moderation/puzzles/$id").second).contains(""""entries":[{"word":"Or","clue":"métal"}]""")

            val name = (AuthoredGridName.parse("Pour Léa") as AuthoredGridName.Parsed.Accepted).name
            authored.rename(id, author, name)
            assertThat(call(HttpMethod.Get, "/moderation/puzzles").second).contains(""""name":"Pour Léa"""")
            assertThat(call(HttpMethod.Get, "/moderation/puzzles/$id").second).contains(""""name":"Pour Léa"""")
            assertThat(call(HttpMethod.Get, "/moderation/puzzles?limit=0").first).isEqualTo(HttpStatusCode.BadRequest)
        }

    @Test
    fun `a removed grid is closed with its reports, and the maintainer still lists and reads it`() =
        serve {
            report()

            // Twice, because a second removal changes nothing.
            repeat(2) { assertThat(call(HttpMethod.Delete, "/moderation/puzzles/$id").first).isEqualTo(HttpStatusCode.NoContent) }

            assertThat(authored.find(id)).isEqualTo(AuthoredPuzzleState.Erased)
            assertThat(report()).isEqualTo(HttpStatusCode.NoContent to "")
            assertThat(reports.listOpen(10)).isEmpty()
            assertThat(call(HttpMethod.Get, "/moderation/removed-puzzles").second).isEqualTo(
                """{"items":[{"id":"$id","authorName":"Camille","removedAt":"2026-12-30T10:00:00Z",""" +
                    """"keptUntil":"2027-01-29T10:00:00Z","createdAt":"2026-12-30T09:59:00Z"}],"nextCursor":null}""",
            )
            assertThat(call(HttpMethod.Get, "/moderation/removed-puzzles?limit=0").first).isEqualTo(HttpStatusCode.BadRequest)
            val read = call(HttpMethod.Get, "/moderation/puzzles/$id").second
            assertThat(read).contains(""""entries":[{"word":"Or","clue":"métal"}]""")
            assertThat(read).contains(""""keptUntil":"2027-01-29T10:00:00Z"}""")
        }

    @Test
    fun `a grid put back is open again, without its old reports`() =
        serve {
            report()
            call(HttpMethod.Delete, "/moderation/puzzles/$id")

            // Twice, because a grid that is not removed has nothing to undo.
            repeat(2) { assertThat(call(HttpMethod.Post, "/moderation/puzzles/$id/restore").first).isEqualTo(HttpStatusCode.NoContent) }

            assertThat(authored.find(id) is AuthoredPuzzleState.Live).isEqualTo(true)
            assertThat(reports.listOpen(10)).isEmpty()
            assertThat(call(HttpMethod.Get, "/moderation/removed-puzzles").second).isEqualTo("""{"items":[],"nextCursor":null}""")
            assertThat(call(HttpMethod.Get, "/moderation/puzzles/$id").second).doesNotContain("keptUntil")
        }

    @Test
    fun `an erased grid, removed before or not, can no longer be read, removed or put back`() {
        for (removedBefore in listOf(true, false)) {
            store()
            serve {
                report()
                if (removedBefore) call(HttpMethod.Delete, "/moderation/puzzles/$id")

                assertThat(call(HttpMethod.Delete, "/moderation/puzzles/$id/text").first).isEqualTo(HttpStatusCode.NoContent)

                assertThat(reports.listOpen(10)).isEmpty()
                for ((method, path) in ROUTES.filter { (_, path) -> "ID" in path && !path.endsWith("/reports") }) {
                    assertThat(call(method, "/moderation$path".replace("ID", "$id")).first).isEqualTo(HttpStatusCode.NotFound)
                }
            }
        }
    }

    @Test
    fun `after 30 days a removed grid is not found, even before its text is deleted`() {
        authored.remove(id, NOW.minus(KEPT_AFTER_REMOVAL))
        serve {
            assertThat(call(HttpMethod.Get, "/moderation/puzzles/$id").first).isEqualTo(HttpStatusCode.NotFound)
            assertThat(call(HttpMethod.Post, "/moderation/puzzles/$id/restore").first).isEqualTo(HttpStatusCode.NotFound)
            assertThat(call(HttpMethod.Get, "/moderation/removed-puzzles").second).isEqualTo("""{"items":[],"nextCursor":null}""")
        }
    }

    @Test
    fun `dismissing the reports leaves the grid`() =
        serve {
            report()

            assertThat(call(HttpMethod.Delete, "/moderation/puzzles/$id/reports").first).isEqualTo(HttpStatusCode.NoContent)
            assertThat(reports.listOpen(10)).isEmpty()
            assertThat(call(HttpMethod.Get, "/moderation/puzzles/$id").first).isEqualTo(HttpStatusCode.OK)
        }

    @Test
    fun `without the capability every moderation route is a 403 and changes nothing`() {
        for (who in listOf(null, maintainer.copy(capabilities = setOf("grilles:generate")))) {
            serve(who) {
                report()
                for ((method, path) in ROUTES) {
                    assertThat(call(method, "/moderation$path".replace("ID", "$id")).first).isEqualTo(HttpStatusCode.Forbidden)
                }
            }
        }
        assertThat(reports.listOpen(10).single().puzzleId).isEqualTo(id)
    }

    private companion object {
        val NOW: Instant = Instant.parse("2026-12-30T10:00:00Z")
        val ROUTES =
            listOf(
                HttpMethod.Get to "/puzzles",
                HttpMethod.Get to "/removed-puzzles",
                HttpMethod.Get to "/puzzles/ID",
                HttpMethod.Delete to "/puzzles/ID",
                HttpMethod.Post to "/puzzles/ID/restore",
                HttpMethod.Delete to "/puzzles/ID/text",
                HttpMethod.Delete to "/puzzles/ID/reports",
            )
    }
}
