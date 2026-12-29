package com.bliss.grid.api.routes

import com.bliss.grid.api.dto.AuthorEntryDto
import com.bliss.grid.api.dto.AuthoredPuzzleSummaryDto
import com.bliss.grid.api.dto.ListAuthoredPuzzlesResponseDto
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.PagePosition
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Clock
import java.time.format.DateTimeFormatter
import java.util.UUID

/** An author's own grids (ADR-0132 §2): a session is enough, so they survive the end of the subscription. */
fun Route.authoredPuzzles(
    authoredPuzzles: AuthoredPuzzleRepository,
    cookieVerifier: CookieVerifier,
    clock: Clock = Clock.systemUTC(),
) {
    get("/v1/puzzles/authored") {
        val caller = call.requireSession(cookieVerifier) ?: return@get
        val request = call.pageRequestOrProblem() ?: return@get
        val page =
            withContext(Dispatchers.IO) {
                request.page({ PagePosition(it.createdAt, it.puzzleId) }) { limit, after ->
                    authoredPuzzles.listByOwner(caller.userId, limit, after)
                }
            }
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(
            ListAuthoredPuzzlesResponseDto(
                page.items.map {
                    AuthoredPuzzleSummaryDto(
                        id = it.puzzleId.toString(),
                        width = it.width,
                        height = it.height,
                        totalLetterCells = it.totalLetterCells,
                        entries = it.entries.map { entry -> AuthorEntryDto(entry.word, entry.clue) },
                        createdAt = DateTimeFormatter.ISO_INSTANT.format(it.createdAt),
                    )
                },
                page.nextCursor,
            ),
        )
    }

    delete("/v1/puzzles/authored/{puzzleId}") {
        val caller = call.requireSession(cookieVerifier) ?: return@delete
        val puzzleId = call.puzzleIdOrProblem() ?: return@delete
        val erased = withContext(Dispatchers.IO) { authoredPuzzles.erase(puzzleId, clock.instant(), caller.userId) }
        if (erased) call.respond(HttpStatusCode.NoContent) else call.respondPuzzleNotFound()
    }
}

internal suspend fun ApplicationCall.puzzleIdOrProblem(): UUID? {
    val puzzleId = parseUuid(parameters["puzzleId"].orEmpty())
    if (puzzleId == null) {
        respondProblem(
            status = HttpStatusCode.BadRequest,
            title = "Identifiant de grille invalide",
            type = INVALID_PUZZLE_ID_TYPE,
            detail = "Le paramètre puzzleId doit être un UUID.",
        )
    }
    return puzzleId
}

internal suspend fun ApplicationCall.respondPuzzleNotFound() =
    respondProblem(
        status = HttpStatusCode.NotFound,
        title = "Grille introuvable",
        type = PUZZLE_NOT_FOUND_TYPE,
        detail = "Aucune grille ne porte cet identifiant.",
    )
