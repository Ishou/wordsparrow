package com.bliss.grid.api.routes

import com.bliss.grid.api.dto.DifficultyDto
import com.bliss.grid.api.mapper.GridToPuzzleMapper
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.puzzle.HintUsageRepository
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.ReadDailySolutionUseCase
import com.bliss.grid.application.puzzle.ReadSmallDailyUseCase
import com.bliss.grid.application.puzzle.VerifyUsageRepository
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Clock

/** The 6x8 grid of a day and, once the day is over, its solution, beside those of the large daily (ADR-0139). */
fun Route.smallDaily(
    smallDailies: PuzzleRepository,
    hintUsageRepository: HintUsageRepository,
    verifyUsageRepository: VerifyUsageRepository,
    cookieVerifier: CookieVerifier,
    mapper: GridToPuzzleMapper = GridToPuzzleMapper(),
    clock: Clock = Clock.systemUTC(),
) {
    val readSmallDaily = ReadSmallDailyUseCase(smallDailies, clock)
    dailySolution(ReadDailySolutionUseCase(smallDailies, clock), SMALL_DAILY_SOLUTION_PATH)

    get("/v1/puzzles/small-daily") {
        val rawDate = call.parameters["date"]?.takeIf { it.isNotBlank() }
        val date = parseDate(rawDate)
        if (rawDate != null && date == null) {
            call.respondProblem(
                status = HttpStatusCode.BadRequest,
                title = "Date invalide",
                type = INVALID_PUZZLE_DATE_TYPE,
                detail = "Le paramètre date doit être au format ISO-8601 YYYY-MM-DD.",
            )
            return@get
        }

        val daily = withContext(Dispatchers.IO) { readSmallDaily.execute(date) }
        if (daily == null) {
            // A refusal kept by a cache would outlive midnight.
            call.response.header(HttpHeaders.CacheControl, "no-store")
            call.respondProblem(
                status = HttpStatusCode.NotFound,
                title = "Aucune petite grille disponible",
                type = NO_DAILY_PUZZLE_TYPE,
                detail = "Aucune petite grille du jour n'est disponible pour cette date.",
            )
            return@get
        }

        val stored = daily.puzzle
        val rawCookie = call.request.cookies[SESSION_COOKIE_NAME]
        if (rawCookie == null) {
            val etag = dailyEtagOf(daily.puzzleId, stored.grid)
            call.response.header(HttpHeaders.CacheControl, "public, no-cache")
            call.response.header(HttpHeaders.ETag, etag)
            if (ifNoneMatchMatches(call.request.headers[HttpHeaders.IfNoneMatch], etag)) {
                call.respond(HttpStatusCode.NotModified)
                return@get
            }
        } else {
            call.response.header(HttpHeaders.CacheControl, "private, no-store")
        }

        val now = clock.instant()
        val budget = hintBudgetFor(cookieVerifier, hintUsageRepository, rawCookie, daily.puzzleId, stored.hintsAllowed, now)
        call.respond(
            mapper.toApi(
                grid = stored.grid,
                puzzleId = daily.puzzleId,
                createdAt = stored.createdAt,
                hintsAllowed = stored.hintsAllowed,
                hintsRemaining = budget.tokensRemaining,
                secondsUntilNextHint = budget.secondsUntilNextHint?.toInt(),
                secondsUntilNextVerify = verifyCooldownFor(cookieVerifier, verifyUsageRepository, rawCookie, daily.puzzleId, now),
                title = stored.title,
                language = stored.language,
                difficulty = DifficultyDto.FACILE,
            ),
        )
    }
}
