package com.bliss.grid.api.routes

import com.bliss.grid.api.auth.ADMIN_SIGNALEMENTS_CAPABILITY
import com.bliss.grid.api.auth.requireCapability
import com.bliss.grid.api.dto.AuthorEntryDto
import com.bliss.grid.api.dto.ListRemovedPuzzlesResponseDto
import com.bliss.grid.api.dto.ListReportedPuzzlesResponseDto
import com.bliss.grid.api.dto.ModeratedPuzzleDto
import com.bliss.grid.api.dto.PuzzleReportCountDto
import com.bliss.grid.api.dto.PuzzleReportReasonDto
import com.bliss.grid.api.dto.RemovedPuzzleDto
import com.bliss.grid.api.dto.ReportPuzzleRequest
import com.bliss.grid.api.dto.ReportedPuzzleDto
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.AuthoredPuzzleState
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.application.puzzle.PuzzleReportReason
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.application.puzzle.RemovedPuzzleSummary
import com.bliss.grid.application.puzzle.ReportedPuzzle
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.Instant
import java.time.format.DateTimeFormatter
import java.util.UUID

private const val TOO_MANY_REPORTS_TYPE: String = "https://bliss.example/errors/too-many-reports"

private val log = LoggerFactory.getLogger("com.bliss.grid.api.routes.ModerationRoute")

/** Anyone reports; the maintainer reads, removes, puts back, erases or dismisses (ADR-0132 §4). */
fun Route.puzzleModeration(
    authoredPuzzles: AuthoredPuzzleRepository,
    reports: PuzzleReportRepository,
    rateLimiter: ReportRateLimiter = ReportRateLimiter(),
    clock: Clock = Clock.systemUTC(),
) {
    post("/v1/puzzles/{puzzleId}/report") {
        val puzzleId = call.puzzleIdOrProblem() ?: return@post
        val body = call.receiveOrProblem<ReportPuzzleRequest>() ?: return@post
        if (!rateLimiter.allow(call.clientAddress())) {
            return@post call.respondProblem(
                status = HttpStatusCode.TooManyRequests,
                title = "Trop de signalements",
                type = TOO_MANY_REPORTS_TYPE,
                detail = "Trop de signalements en peu de temps.",
            )
        }
        val reason = PuzzleReportReason.valueOf(body.reason.name)
        // An alert rule looks for this event name (infra/observability/alerts).
        if (withContext(Dispatchers.IO) { reports.report(puzzleId, reason, clock.instant()) }) {
            log.warn("event=authored_puzzle_reported puzzle_id={} reason={}", puzzleId, reason)
        }
        call.respond(HttpStatusCode.NoContent)
    }

    get("/v1/moderation/puzzles") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get
        val request = call.pageRequestOrProblem() ?: return@get
        val page = withContext(Dispatchers.IO) { request.page({ PagePosition(it.lastReportedAt, it.puzzleId) }, reports::listOpen) }
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(ListReportedPuzzlesResponseDto(page.items.map { it.toDto() }, page.nextCursor))
    }

    get("/v1/moderation/puzzles/{puzzleId}") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get
        val puzzleId = call.puzzleIdOrProblem() ?: return@get
        val puzzle =
            withContext(Dispatchers.IO) {
                (authoredPuzzles.find(puzzleId) as? AuthoredPuzzleState.Live)?.puzzle?.toModerated(keptUntil = null)
                    ?: authoredPuzzles.findRemoved(puzzleId, clock.instant())?.let { it.puzzle.toModerated(it.keptUntil) }
            } ?: return@get call.respondPuzzleNotFound()
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(puzzle)
    }

    get("/v1/moderation/removed-puzzles") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@get
        val request = call.pageRequestOrProblem() ?: return@get
        val page =
            withContext(Dispatchers.IO) {
                request.page({ PagePosition(it.removedAt, it.puzzleId) }) { limit, after ->
                    authoredPuzzles.listRemoved(clock.instant(), limit, after)
                }
            }
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(ListRemovedPuzzlesResponseDto(page.items.map { it.toDto() }, page.nextCursor))
    }

    delete("/v1/moderation/puzzles/{puzzleId}") {
        call.moderate("authored_puzzle_removed") { authoredPuzzles.remove(it, clock.instant()) }
    }

    post("/v1/moderation/puzzles/{puzzleId}/restore") {
        call.moderate("authored_puzzle_restored") { authoredPuzzles.restore(it, clock.instant()) }
    }

    delete("/v1/moderation/puzzles/{puzzleId}/text") {
        call.moderate("authored_puzzle_erased") { authoredPuzzles.eraseAny(it, clock.instant()) }
    }

    delete("/v1/moderation/puzzles/{puzzleId}/reports") {
        if (!call.requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return@delete
        val puzzleId = call.puzzleIdOrProblem() ?: return@delete
        withContext(Dispatchers.IO) { reports.dismiss(puzzleId) }
        log.info("event=authored_puzzle_reports_dismissed puzzle_id={}", puzzleId)
        call.respond(HttpStatusCode.NoContent)
    }
}

/** Applies [change] to the grid of the path; it answers false when there is no text left to act on. */
private suspend fun ApplicationCall.moderate(
    event: String,
    change: (UUID) -> Boolean,
) {
    if (!requireCapability(ADMIN_SIGNALEMENTS_CAPABILITY)) return
    val puzzleId = puzzleIdOrProblem() ?: return
    if (!withContext(Dispatchers.IO) { change(puzzleId) }) return respondPuzzleNotFound()
    log.info("event={} puzzle_id={}", event, puzzleId)
    respond(HttpStatusCode.NoContent)
}

// The ingress overwrites this header, so a caller cannot choose its value.
private fun ApplicationCall.clientAddress(): String = request.headers["X-Real-IP"] ?: request.local.remoteAddress

private fun AuthoredPuzzle.toModerated(keptUntil: Instant?) =
    ModeratedPuzzleDto(
        id = puzzleId.toString(),
        authorName = authorName,
        entries = entries.map { AuthorEntryDto(it.word, it.clue) },
        createdAt = DateTimeFormatter.ISO_INSTANT.format(createdAt),
        name = name,
        keptUntil = keptUntil?.let(DateTimeFormatter.ISO_INSTANT::format),
    )

private fun RemovedPuzzleSummary.toDto() =
    RemovedPuzzleDto(
        id = puzzleId.toString(),
        authorName = authorName,
        removedAt = DateTimeFormatter.ISO_INSTANT.format(removedAt),
        keptUntil = DateTimeFormatter.ISO_INSTANT.format(keptUntil),
        createdAt = DateTimeFormatter.ISO_INSTANT.format(createdAt),
        name = name,
    )

private fun ReportedPuzzle.toDto() =
    ReportedPuzzleDto(
        id = puzzleId.toString(),
        authorName = authorName,
        reports = counts.toSortedMap().map { (reason, count) -> PuzzleReportCountDto(PuzzleReportReasonDto.valueOf(reason.name), count) },
        lastReportedAt = DateTimeFormatter.ISO_INSTANT.format(lastReportedAt),
        createdAt = DateTimeFormatter.ISO_INSTANT.format(createdAt),
        name = name,
    )
