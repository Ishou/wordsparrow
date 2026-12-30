package com.bliss.grid.api.routes

import com.bliss.grid.api.auth.CAPABILITY_REQUIRED_TYPE
import com.bliss.grid.api.dto.CreateCustomPuzzleRequest
import com.bliss.grid.api.dto.CustomPuzzleSettingsDto
import com.bliss.grid.api.dto.CustomPuzzleSolutionDto
import com.bliss.grid.api.dto.CustomPuzzleSummaryDto
import com.bliss.grid.api.dto.ListCustomPuzzlesResponseDto
import com.bliss.grid.api.dto.ValidateWordRequest
import com.bliss.grid.api.dto.ValidateWordResult
import com.bliss.grid.api.mapper.GridToPuzzleMapper
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.auth.WhoAmI
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleOutcome
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.CustomPuzzleRepository
import com.bliss.grid.application.puzzle.FilledCellInput
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.application.puzzle.ReadCustomSolutionUseCase
import com.bliss.grid.application.puzzle.ValidateWordOutcome
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.request.ContentTransformationException
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import java.time.format.DateTimeFormatter

private const val GENERATE_CAPABILITY: String = "grilles:generate"
private const val MAX_LISTED: Int = 100
private const val GENERATION_BUSY_TYPE: String = "https://bliss.example/errors/generation-busy"
private const val GENERATION_IN_PROGRESS_TYPE: String = "https://bliss.example/errors/generation-in-progress"

/** Custom solo grids (ADR-0128): creation needs the capability, everything else only a session. */
fun Route.customPuzzles(
    createCustomPuzzle: CreateCustomPuzzleUseCase,
    checkCustomWord: CheckCustomWordUseCase,
    readCustomSolution: ReadCustomSolutionUseCase,
    customPuzzles: CustomPuzzleRepository,
    cookieVerifier: CookieVerifier,
    mapper: GridToPuzzleMapper = GridToPuzzleMapper(),
) {
    post("/v1/puzzles/custom") {
        val caller = call.requireSubscriber(cookieVerifier) ?: return@post
        val body = call.receiveOrProblem<CreateCustomPuzzleRequest>() ?: return@post
        val allowed = PUZZLE_MIN_DIMENSION..PUZZLE_MAX_DIMENSION
        if (body.width !in allowed || body.height !in allowed) {
            call.respondProblem(
                status = HttpStatusCode.BadRequest,
                title = "Dimensions de grille invalides",
                type = INVALID_DIMENSIONS_TYPE,
                detail = "La largeur et la hauteur doivent être comprises entre $PUZZLE_MIN_DIMENSION et $PUZZLE_MAX_DIMENSION.",
            )
            return@post
        }
        val outcome =
            withContext(Dispatchers.IO) {
                createCustomPuzzle.execute(caller.userId, body.width, body.height, body.confirmWords) {
                    cookieVerifier.verifyFresh(call.request.cookies[SESSION_COOKIE_NAME])?.userId == caller.userId
                }
            }
        when (outcome) {
            is CreateCustomPuzzleOutcome.Created ->
                call.respond(
                    HttpStatusCode.Created,
                    mapper.toApi(
                        grid = outcome.stored.grid,
                        puzzleId = outcome.custom.puzzleId,
                        createdAt = outcome.stored.createdAt,
                        hintsAllowed = outcome.stored.hintsAllowed,
                        title = outcome.stored.title,
                        language = outcome.stored.language,
                        custom = CustomPuzzleSettingsDto(outcome.custom.confirmWords),
                    ),
                )
            CreateCustomPuzzleOutcome.AlreadyGenerating -> call.respondAlreadyGenerating()
            CreateCustomPuzzleOutcome.ServerBusy -> call.respondGenerationBusy()
            CreateCustomPuzzleOutcome.GenerationFailed ->
                call.respondProblem(
                    status = HttpStatusCode.UnprocessableEntity,
                    title = "Échec de la génération de grille",
                    type = PUZZLE_GENERATION_FAILED_TYPE,
                    detail = "Le générateur n'a pas pu satisfaire les contraintes demandées.",
                )
            CreateCustomPuzzleOutcome.SessionRevoked -> call.respondAuthRequired()
        }
    }

    get("/v1/puzzles/custom") {
        val caller = call.requireSession(cookieVerifier) ?: return@get
        val items = withContext(Dispatchers.IO) { customPuzzles.listByOwner(caller.userId, MAX_LISTED) }
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        call.respond(
            ListCustomPuzzlesResponseDto(
                items.map {
                    CustomPuzzleSummaryDto(
                        id = it.puzzleId.toString(),
                        width = it.width,
                        height = it.height,
                        confirmWords = it.confirmWords,
                        totalLetterCells = it.totalLetterCells,
                        createdAt = DateTimeFormatter.ISO_INSTANT.format(it.createdAt),
                    )
                },
            ),
        )
    }

    get("/v1/puzzles/custom/{puzzleId}/solution") {
        call.response.header(HttpHeaders.CacheControl, "private, no-store")
        val caller = call.requireSession(cookieVerifier) ?: return@get
        val puzzleId = call.puzzleIdOrProblem() ?: return@get
        val stored = withContext(Dispatchers.IO) { readCustomSolution.execute(puzzleId, caller.userId) }
        if (stored == null) {
            call.respondPuzzleNotFound()
        } else {
            call.respond(CustomPuzzleSolutionDto(puzzleId.toString(), lettersOf(stored.grid)))
        }
    }

    post("/v1/puzzles/{puzzleId}/check-word") {
        val caller = call.requireSession(cookieVerifier) ?: return@post
        val rawId = call.parameters["puzzleId"].orEmpty()
        val puzzleId =
            parseUuid(rawId) ?: run {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Identifiant de grille invalide",
                    type = INVALID_PUZZLE_ID_TYPE,
                    detail = "Le paramètre puzzleId doit être un UUID, reçu : '$rawId'.",
                )
                return@post
            }
        val body = call.receiveOrProblem<ValidateWordRequest>() ?: return@post
        val inputs = body.cells.map { FilledCellInput(it.row, it.column, it.letter) }
        when (val outcome = withContext(Dispatchers.IO) { checkCustomWord.execute(puzzleId, caller.userId, inputs) }) {
            is ValidateWordOutcome.Result -> call.respond(ValidateWordResult(correct = outcome.correct))
            is ValidateWordOutcome.PuzzleNotFound ->
                call.respondProblem(
                    status = HttpStatusCode.NotFound,
                    title = "Grille introuvable",
                    type = PUZZLE_NOT_FOUND_TYPE,
                    detail = "Aucune grille pour l'identifiant '$puzzleId'.",
                )
            is ValidateWordOutcome.RequestInvalid ->
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Requête de validation invalide",
                    type = INVALID_VALIDATE_REQUEST_TYPE,
                    detail = outcome.reason,
                )
        }
    }
}

internal suspend fun ApplicationCall.requireSession(verifier: CookieVerifier): WhoAmI? {
    val caller = verifier.verify(request.cookies[SESSION_COOKIE_NAME])
    if (caller == null) respondAuthRequired()
    return caller
}

internal suspend fun ApplicationCall.respondGenerationBusy() {
    response.header(HttpHeaders.RetryAfter, GenerationSlots.RETRY_AFTER_SECONDS)
    respondProblem(
        status = HttpStatusCode.ServiceUnavailable,
        title = "Trop de grilles en préparation",
        type = GENERATION_BUSY_TYPE,
        detail = "Trop de grilles sont en préparation. Réessayez dans un instant.",
    )
}

internal suspend fun ApplicationCall.requireSubscriber(verifier: CookieVerifier): WhoAmI? {
    val caller = requireSession(verifier) ?: return null
    if (GENERATE_CAPABILITY in caller.capabilities) return caller
    respondProblem(
        status = HttpStatusCode.Forbidden,
        title = "Abonnement requis",
        type = CAPABILITY_REQUIRED_TYPE,
        detail = "Les grilles sur mesure sont réservées aux abonnés.",
    )
    return null
}

internal suspend fun ApplicationCall.respondAlreadyGenerating() =
    respondProblem(
        status = HttpStatusCode.TooManyRequests,
        title = "Génération déjà en cours",
        type = GENERATION_IN_PROGRESS_TYPE,
        detail = "Une grille est déjà en cours de génération pour ce compte.",
    )

internal suspend fun ApplicationCall.respondAuthRequired() =
    respondProblem(
        status = HttpStatusCode.Unauthorized,
        title = "Authentification requise",
        type = AUTH_REQUIRED_TYPE,
        detail = "Cette action nécessite une session valide.",
    )

// The parser's message quotes the body, which may hold an author's private words, so it is not passed on.
internal suspend inline fun <reified T : Any> ApplicationCall.receiveOrProblem(): T? {
    try {
        return receive<T>()
    } catch (_: BadRequestException) {
    } catch (_: SerializationException) {
    } catch (_: ContentTransformationException) {
    }
    respondProblem(
        status = HttpStatusCode.BadRequest,
        title = "Corps de requête invalide",
        type = INVALID_REQUEST_BODY_TYPE,
        detail = "Le corps de la requête est illisible ou incomplet.",
    )
    return null
}
