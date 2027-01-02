package com.bliss.grid.api.routes

import com.bliss.grid.api.dto.AuthorEntryDto
import com.bliss.grid.api.dto.AuthoredEntryErrorDto
import com.bliss.grid.api.dto.AuthoredPuzzleNameDto
import com.bliss.grid.api.dto.AuthoredPuzzleSummaryDto
import com.bliss.grid.api.dto.CreateAuthoredPuzzleRequest
import com.bliss.grid.api.dto.ListAuthoredPuzzlesResponseDto
import com.bliss.grid.api.dto.NameAuthoredPuzzleRequest
import com.bliss.grid.api.mapper.GridToPuzzleMapper
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.puzzle.AuthoredPuzzle
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleOutcome
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleUseCase
import com.bliss.grid.application.puzzle.PagePosition
import com.bliss.grid.domain.authoring.AuthorEntriesError
import com.bliss.grid.domain.authoring.AuthorEntryInput
import com.bliss.grid.domain.authoring.AuthoredGridName
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.put
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import java.time.Clock
import java.time.format.DateTimeFormatter
import java.util.UUID

private const val INVALID_ENTRIES_TYPE: String = "https://bliss.example/errors/invalid-authored-entries"
private const val WORDS_DO_NOT_FIT_TYPE: String = "https://bliss.example/errors/authored-words-do-not-fit"
private const val DAILY_QUOTA_REACHED_TYPE: String = "https://bliss.example/errors/authored-daily-quota-reached"
private const val NAME_TOO_LONG_TYPE: String = "https://bliss.example/errors/authored-name-too-long"

/** An author's own grids (ADR-0132 §2): creating needs the capability, the rest only a session, so they survive the subscription. */
fun Route.authoredPuzzles(
    createAuthoredPuzzle: CreateAuthoredPuzzleUseCase,
    authoredPuzzles: AuthoredPuzzleRepository,
    cookieVerifier: CookieVerifier,
    clock: Clock = Clock.systemUTC(),
    mapper: GridToPuzzleMapper = GridToPuzzleMapper(),
) {
    post("/v1/puzzles/authored") {
        val caller = call.requireSubscriber(cookieVerifier) ?: return@post
        val body = call.receiveOrProblem<CreateAuthoredPuzzleRequest>() ?: return@post
        val cookie = call.request.cookies[SESSION_COOKIE_NAME]
        val outcome =
            withContext(Dispatchers.IO) {
                createAuthoredPuzzle.execute(caller.userId, caller.displayName, body.entries.map { AuthorEntryInput(it.word, it.clue) }) {
                    cookieVerifier.verifyFresh(cookie)?.userId == caller.userId
                }
            }
        call.respondCreation(outcome, mapper)
    }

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
                        name = it.name,
                    )
                },
                page.nextCursor,
            ),
        )
    }

    put("/v1/puzzles/authored/{puzzleId}/name") {
        val caller = call.requireSession(cookieVerifier) ?: return@put
        val puzzleId = call.puzzleIdOrProblem() ?: return@put
        val body = call.receiveOrProblem<NameAuthoredPuzzleRequest>() ?: return@put
        val name =
            when (val parsed = AuthoredGridName.parse(body.name)) {
                is AuthoredGridName.Parsed.Accepted -> parsed.name
                AuthoredGridName.Parsed.TooLong ->
                    return@put call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Nom trop long",
                        type = NAME_TOO_LONG_TYPE,
                        detail = "Le nom d'une grille tient en ${AuthoredGridName.MAX_LENGTH} caractères.",
                    )
            }
        val renamed = withContext(Dispatchers.IO) { authoredPuzzles.rename(puzzleId, caller.userId, name) }
        if (renamed) call.respond(AuthoredPuzzleNameDto(name?.value)) else call.respondPuzzleNotFound()
    }

    delete("/v1/puzzles/authored/{puzzleId}") {
        val caller = call.requireSession(cookieVerifier) ?: return@delete
        val puzzleId = call.puzzleIdOrProblem() ?: return@delete
        val erased = withContext(Dispatchers.IO) { authoredPuzzles.erase(puzzleId, clock.instant(), caller.userId) }
        if (erased) call.respond(HttpStatusCode.NoContent) else call.respondPuzzleNotFound()
    }
}

private fun GridToPuzzleMapper.toApi(puzzle: AuthoredPuzzle) =
    toApi(
        grid = puzzle.grid,
        puzzleId = puzzle.puzzleId,
        createdAt = puzzle.createdAt,
        hintsAllowed = puzzle.stored.hintsAllowed,
        title = puzzle.stored.title,
        language = puzzle.stored.language,
        authored = puzzle,
    )

private suspend fun ApplicationCall.respondCreation(
    outcome: CreateAuthoredPuzzleOutcome,
    mapper: GridToPuzzleMapper,
) = when (outcome) {
    is CreateAuthoredPuzzleOutcome.Created -> respond(HttpStatusCode.Created, mapper.toApi(outcome.puzzle))
    is CreateAuthoredPuzzleOutcome.Invalid ->
        respondProblem(
            status = HttpStatusCode.BadRequest,
            title = "Mots ou définitions refusés",
            type = INVALID_ENTRIES_TYPE,
            detail = "Des mots ou des définitions sont à corriger.",
            errors = outcome.errors.map { it.toDto() },
        )
    is CreateAuthoredPuzzleOutcome.DoesNotFit ->
        respondProblem(
            status = HttpStatusCode.UnprocessableEntity,
            title = "Mots impossibles à placer",
            type = WORDS_DO_NOT_FIT_TYPE,
            detail = "Aucune grille ne contient tous ces mots.",
            leftOutEntryIndexes = outcome.leftOut,
        )
    CreateAuthoredPuzzleOutcome.AlreadyGenerating -> respondAlreadyGenerating()
    CreateAuthoredPuzzleOutcome.ServerBusy -> respondGenerationBusy()
    CreateAuthoredPuzzleOutcome.QuotaReached ->
        respondProblem(
            status = HttpStatusCode.TooManyRequests,
            title = "Limite de grilles atteinte",
            type = DAILY_QUOTA_REACHED_TYPE,
            detail = "Un compte crée au plus ${CreateAuthoredPuzzleUseCase.DAILY_QUOTA} grilles en 24 heures.",
        )
    CreateAuthoredPuzzleOutcome.SessionRevoked -> respondAuthRequired()
}

internal fun AuthorEntriesError.toDto(): AuthoredEntryErrorDto =
    when (this) {
        is AuthorEntriesError.TooFew -> AuthoredEntryErrorDto("too_few_entries")
        is AuthorEntriesError.TooMany -> AuthoredEntryErrorDto("too_many_entries")
        // Renaming a constant of the enum would change the wire.
        is AuthorEntriesError.InvalidEntry -> AuthoredEntryErrorDto(problem.name.lowercase(), index)
        is AuthorEntriesError.DuplicateWord -> AuthoredEntryErrorDto("duplicate_word", index, firstIndex)
        is AuthorEntriesError.DuplicateClue -> AuthoredEntryErrorDto("duplicate_clue", index, firstIndex)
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
