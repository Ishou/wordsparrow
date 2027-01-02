package com.bliss.grid.api.routes

import com.bliss.grid.api.dto.DailySolutionDto
import com.bliss.grid.api.dto.RevealedCellDto
import com.bliss.grid.application.puzzle.ReadDailySolutionUseCase
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.LetterCell
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.format.DateTimeParseException

private const val SOLUTION_NOT_AVAILABLE_TYPE: String = "https://bliss.example/errors/solution-not-available"

internal const val DAILY_SOLUTION_PATH: String = "/v1/puzzles/daily/solution"
internal const val SMALL_DAILY_SOLUTION_PATH: String = "/v1/puzzles/small-daily/solution"

/** The letters of a past daily, the same for everyone (ADR-0135), at the [path] of its size (ADR-0139). */
fun Route.dailySolution(
    readDailySolution: ReadDailySolutionUseCase,
    path: String = DAILY_SOLUTION_PATH,
) {
    get(path) {
        val date = parseDate(call.parameters["date"])
        if (date == null) {
            call.response.header(HttpHeaders.CacheControl, "no-store")
            call.respondProblem(
                status = HttpStatusCode.BadRequest,
                title = "Date invalide",
                type = INVALID_PUZZLE_DATE_TYPE,
                detail = "Le paramètre date doit être au format ISO-8601 YYYY-MM-DD.",
            )
            return@get
        }

        val daily = withContext(Dispatchers.IO) { readDailySolution.execute(date) }
        if (daily == null) {
            // A refusal kept by a cache would outlive midnight.
            call.response.header(HttpHeaders.CacheControl, "no-store")
            call.respondProblem(
                status = HttpStatusCode.NotFound,
                title = "Solution indisponible",
                type = SOLUTION_NOT_AVAILABLE_TYPE,
                detail = "La solution d'une grille du jour se lit à partir du lendemain.",
            )
            return@get
        }

        // The id alone: a correction under the same id changes clues, never letters (ADR-0108).
        val etag = "\"${daily.puzzleId}\""
        call.response.header(HttpHeaders.CacheControl, "public, no-cache")
        call.response.header(HttpHeaders.ETag, etag)
        call.response.header("X-Robots-Tag", "noindex")
        if (ifNoneMatchMatches(call.request.headers[HttpHeaders.IfNoneMatch], etag)) {
            call.respond(HttpStatusCode.NotModified)
            return@get
        }
        call.respond(DailySolutionDto(daily.puzzleId.toString(), date.toString(), lettersOf(daily.puzzle.grid)))
    }
}

internal fun lettersOf(grid: Grid): List<RevealedCellDto> =
    grid.cells
        .mapNotNull { (position, cell) ->
            (cell as? LetterCell)?.let { RevealedCellDto(position.row.value, position.column.value, it.letter.toString()) }
        }.sortedWith(compareBy({ it.row }, { it.column }))

internal fun parseDate(raw: String?): LocalDate? =
    try {
        raw?.let(LocalDate::parse)
    } catch (_: DateTimeParseException) {
        null
    }
