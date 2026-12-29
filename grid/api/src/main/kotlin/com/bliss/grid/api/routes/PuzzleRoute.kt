package com.bliss.grid.api.routes

import com.bliss.grid.api.dto.AuthoredEntryErrorDto
import com.bliss.grid.api.dto.AuthoredPuzzleInfoDto
import com.bliss.grid.api.dto.CustomPuzzleSettingsDto
import com.bliss.grid.api.dto.DifficultyDto
import com.bliss.grid.api.dto.ListDailyPuzzlesResponseDto
import com.bliss.grid.api.dto.ProblemDetails
import com.bliss.grid.api.dto.PuzzleSummaryDto
import com.bliss.grid.api.dto.ResolveWordRequest
import com.bliss.grid.api.dto.ResolveWordResult
import com.bliss.grid.api.dto.RevealCellHintRequest
import com.bliss.grid.api.dto.RevealCellHintResult
import com.bliss.grid.api.dto.RevealedCellDto
import com.bliss.grid.api.dto.ValidatePuzzleRequest
import com.bliss.grid.api.dto.ValidatePuzzleResult
import com.bliss.grid.api.dto.ValidateWordRequest
import com.bliss.grid.api.dto.ValidateWordResult
import com.bliss.grid.api.dto.VerifyCellVerdictDto
import com.bliss.grid.api.dto.VerifyGridRequest
import com.bliss.grid.api.dto.VerifyGridResponse
import com.bliss.grid.api.dto.toNullableIntWire
import com.bliss.grid.api.mapper.GridToPuzzleMapper
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.puzzle.CustomPuzzleRepository
import com.bliss.grid.application.puzzle.DailyPuzzleSelector
import com.bliss.grid.application.puzzle.FilledCellInput
import com.bliss.grid.application.puzzle.FindPuzzleUseCase
import com.bliss.grid.application.puzzle.FoundPuzzle
import com.bliss.grid.application.puzzle.HintBudgetCalculator
import com.bliss.grid.application.puzzle.HintUsageRepository
import com.bliss.grid.application.puzzle.HintWriteCoordinator
import com.bliss.grid.application.puzzle.ListDailyPuzzlesUseCase
import com.bliss.grid.application.puzzle.LoadOrGeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.PuzzleRepository
import com.bliss.grid.application.puzzle.ResolveWordOutcome
import com.bliss.grid.application.puzzle.ResolveWordUseCase
import com.bliss.grid.application.puzzle.RevealCellHintOutcome
import com.bliss.grid.application.puzzle.RevealCellHintUseCase
import com.bliss.grid.application.puzzle.ValidatePuzzleOutcome
import com.bliss.grid.application.puzzle.ValidatePuzzleUseCase
import com.bliss.grid.application.puzzle.ValidateWordOutcome
import com.bliss.grid.application.puzzle.ValidateWordUseCase
import com.bliss.grid.application.puzzle.VerifyGridOutcome
import com.bliss.grid.application.puzzle.VerifyGridUseCase
import com.bliss.grid.application.puzzle.VerifyUsageRepository
import com.bliss.grid.domain.generation.ClueCooldownRepository
import com.bliss.grid.domain.model.Grid
import com.bliss.grid.domain.model.WordAxis
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.security.MessageDigest
import java.time.Clock
import java.time.Duration
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.format.DateTimeParseException
import java.util.UUID

// Mirrors minimum/maximum from PuzzleWidth/PuzzleHeight in openapi.yaml; keep in sync manually.
internal const val PUZZLE_MIN_DIMENSION: Int = 5
internal const val PUZZLE_MAX_DIMENSION: Int = 28

internal const val INVALID_DIMENSIONS_TYPE: String =
    "https://bliss.example/errors/invalid-puzzle-dimensions"
internal const val INVALID_PUZZLE_ID_TYPE: String =
    "https://bliss.example/errors/invalid-puzzle-id"
private const val INVALID_PUZZLE_DATE_TYPE: String =
    "https://bliss.example/errors/invalid-puzzle-date"
internal const val PUZZLE_NOT_FOUND_TYPE: String =
    "https://bliss.example/errors/puzzle-not-found"
private const val PUZZLE_REMOVED_TYPE: String =
    "https://bliss.example/errors/puzzle-removed"
private const val NO_DAILY_PUZZLE_TYPE: String =
    "https://bliss.example/errors/no-daily-puzzle"
internal const val PUZZLE_GENERATION_FAILED_TYPE: String =
    "https://bliss.example/errors/puzzle-generation-failed"
private const val INVALID_SESSION_ID_TYPE: String =
    "https://bliss.example/errors/invalid-session-id"
private const val INVALID_COORD_TYPE: String =
    "https://bliss.example/errors/invalid-coord"
internal const val INVALID_REQUEST_BODY_TYPE: String =
    "https://bliss.example/errors/invalid-request-body"
internal const val INVALID_VALIDATE_REQUEST_TYPE: String =
    "https://bliss.example/errors/invalid-validate-request"
private const val HINT_BUDGET_EXHAUSTED_TYPE: String =
    "https://bliss.example/errors/hint-budget-exhausted"
private const val VERIFY_COOLDOWN_ACTIVE_TYPE: String =
    "https://bliss.example/errors/verify-cooldown-active"
internal const val AUTH_REQUIRED_TYPE: String =
    "https://bliss.example/errors/auth-required"
private const val FORBIDDEN_TYPE: String =
    "https://bliss.example/errors/forbidden"
private const val SERVICE_AUTH_REQUIRED_TYPE: String =
    "https://bliss.example/errors/service-auth-required"
private const val CLUE_NOT_ON_PUZZLE_TYPE: String =
    "https://bliss.example/errors/clue-not-on-puzzle"

internal const val SESSION_COOKIE_NAME: String = "__Secure-ws_session"
private const val HINT_CAPABILITY: String = "hint"

/** Grid bounded-context HTTP surface (ADR-0003 §4): puzzle GET/daily-GET, hint POST (authed-only), validate POST. */
fun Route.puzzles(
    loadOrGenerate: LoadOrGeneratePuzzleUseCase,
    revealCellHint: RevealCellHintUseCase,
    validatePuzzle: ValidatePuzzleUseCase,
    validateWord: ValidateWordUseCase,
    resolveWord: ResolveWordUseCase,
    verifyGrid: VerifyGridUseCase,
    puzzleRepository: PuzzleRepository,
    hintUsageRepository: HintUsageRepository,
    verifyUsageRepository: VerifyUsageRepository,
    hintWriteCoordinator: HintWriteCoordinator,
    cookieVerifier: CookieVerifier,
    listDailyPuzzles: ListDailyPuzzlesUseCase = ListDailyPuzzlesUseCase(puzzleRepository),
    mapper: GridToPuzzleMapper = GridToPuzzleMapper(),
    dailyPuzzleSelector: DailyPuzzleSelector = DailyPuzzleSelector(),
    clock: Clock = Clock.systemUTC(),
    customPuzzles: CustomPuzzleRepository? = null,
    findPuzzle: FindPuzzleUseCase = FindPuzzleUseCase(puzzleRepository),
    wordValidateServiceToken: String? = System.getenv("WORD_VALIDATE_SERVICE_TOKEN"),
) {
    val log = LoggerFactory.getLogger("com.bliss.grid.api.routes.PuzzleRoute")

    get("/v1/puzzles/daily") {
        val rawDate = call.parameters["date"]
        val date =
            if (rawDate.isNullOrBlank()) {
                LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
            } else {
                try {
                    LocalDate.parse(rawDate)
                } catch (_: DateTimeParseException) {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Date invalide",
                        type = INVALID_PUZZLE_DATE_TYPE,
                        detail = "Le paramètre date doit être au format ISO-8601 YYYY-MM-DD, reçu : '$rawDate'.",
                    )
                    return@get
                }
            }

        // Resolve the date to its most-recently-created row (ADR-0081); Dispatchers.IO keeps JDBC off the event loop.
        val current = withContext(Dispatchers.IO) { puzzleRepository.getCurrentForDate(date) }
        if (current == null) {
            call.respondProblem(
                status = HttpStatusCode.NotFound,
                title = "Aucune grille du jour disponible",
                type = NO_DAILY_PUZZLE_TYPE,
                detail = "La grille du jour n'a pas encore été générée pour cette date.",
            )
            return@get
        }
        val puzzleId = current.puzzleId
        val stored = current.puzzle
        val rawCookie = call.request.cookies[SESSION_COOKIE_NAME]
        if (rawCookie == null) {
            // ADR-0089 §3/§7: edge-cacheable until UTC midnight. The etag folds in the clue content, not just the id, so an in-place clue correction (ADR-0108, same id) flips it and revalidation returns 200 instead of a stale 304.
            val etag = dailyEtagOf(puzzleId, stored.grid)
            call.response.header(HttpHeaders.CacheControl, publicCacheControlUntilUtcMidnight(clock.instant()))
            call.response.header(HttpHeaders.ETag, etag)
            if (ifNoneMatchMatches(call.request.headers[HttpHeaders.IfNoneMatch], etag)) {
                call.respond(HttpStatusCode.NotModified)
                return@get
            }
        } else {
            call.response.header(HttpHeaders.CacheControl, "private, no-store")
        }
        val difficulty = DifficultyDto.fromWire(dailyPuzzleSelector.difficultyForDate(date))
        val rawGridNumber = dailyPuzzleSelector.gridNumberForDate(date)
        val gridNumber = if (rawGridNumber >= 1) rawGridNumber else null
        val budget =
            hintBudgetFor(
                cookieVerifier = cookieVerifier,
                hintUsageRepository = hintUsageRepository,
                rawCookie = rawCookie,
                puzzleId = puzzleId,
                hintsAllowed = stored.hintsAllowed,
                now = clock.instant(),
            )
        val secondsUntilNextVerify =
            verifyCooldownFor(
                cookieVerifier = cookieVerifier,
                verifyUsageRepository = verifyUsageRepository,
                rawCookie = rawCookie,
                puzzleId = puzzleId,
                now = clock.instant(),
            )
        call.respond(
            mapper.toApi(
                grid = stored.grid,
                puzzleId = puzzleId,
                createdAt = stored.createdAt,
                hintsAllowed = stored.hintsAllowed,
                hintsRemaining = budget.tokensRemaining,
                secondsUntilNextHint = budget.secondsUntilNextHint?.toInt(),
                secondsUntilNextVerify = secondsUntilNextVerify,
                title = stored.title,
                language = stored.language,
                difficulty = difficulty,
                gridNumber = gridNumber,
            ),
        )
    }

    get("/v1/puzzles/daily/list") {
        val today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC)
        val from =
            when (val parsed = parseOptionalDate(call.parameters["from"], "from")) {
                is DateParse.Invalid -> {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Date invalide",
                        type = INVALID_PUZZLE_DATE_TYPE,
                        detail = parsed.detail,
                    )
                    return@get
                }
                is DateParse.Ok -> parsed.value
            }
        val to =
            when (val parsed = parseOptionalDate(call.parameters["to"], "to")) {
                is DateParse.Invalid -> {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Date invalide",
                        type = INVALID_PUZZLE_DATE_TYPE,
                        detail = parsed.detail,
                    )
                    return@get
                }
                is DateParse.Ok -> parsed.value
            }

        val started = clock.millis()
        val result = withContext(Dispatchers.IO) { listDailyPuzzles.execute(from = from, to = to, today = today) }
        val items =
            result.items.map { item ->
                PuzzleSummaryDto(
                    id = item.id.toString(),
                    date = item.date.toString(),
                    gridNumber = item.gridNumber,
                    difficulty = item.difficulty?.let(DifficultyDto::fromWire),
                    totalLetterCells = item.totalLetterCells,
                )
            }
        // ADR-0089 §3: no edge caching for the list (unbounded query variants defeat exact-URL purge), so no s-maxage.
        val etag = listEtagOf(result.items.map { it.id }, result.hasMore)
        call.response.header(HttpHeaders.CacheControl, "public, no-cache")
        call.response.header(HttpHeaders.ETag, etag)
        if (ifNoneMatchMatches(call.request.headers[HttpHeaders.IfNoneMatch], etag)) {
            call.respond(HttpStatusCode.NotModified)
        } else {
            call.respond(ListDailyPuzzlesResponseDto(items = items, hasMore = result.hasMore))
        }
        log.info(
            "list_daily_puzzles from={} to={} items_returned={} has_more={} latency_ms={}",
            from ?: "(default)",
            to ?: "(default)",
            items.size,
            result.hasMore,
            clock.millis() - started,
        )
    }

    get("/v1/puzzles/{puzzleId}") {
        val rawId = call.parameters["puzzleId"].orEmpty()
        val puzzleId =
            parseUuid(rawId) ?: run {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Identifiant de grille invalide",
                    type = INVALID_PUZZLE_ID_TYPE,
                    detail = "Le paramètre puzzleId doit être un UUID, reçu : '$rawId'.",
                )
                return@get
            }

        val width =
            when (val parsed = parseDimension(call.parameters["width"], "width")) {
                is DimensionParse.Invalid -> {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Dimensions de grille invalides",
                        type = INVALID_DIMENSIONS_TYPE,
                        detail = parsed.detail,
                    )
                    return@get
                }
                is DimensionParse.Ok -> parsed.value
            }
        val height =
            when (val parsed = parseDimension(call.parameters["height"], "height")) {
                is DimensionParse.Invalid -> {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Dimensions de grille invalides",
                        type = INVALID_DIMENSIONS_TYPE,
                        detail = parsed.detail,
                    )
                    return@get
                }
                is DimensionParse.Ok -> parsed.value
            }

        val rawSession = call.request.headers["X-Session-Id"]
        val sessionId =
            if (rawSession.isNullOrBlank()) {
                null
            } else {
                val parsed = parseUuid(rawSession)
                val detail =
                    when {
                        parsed == null ->
                            "L'en-tête X-Session-Id doit être un UUID, reçu : '$rawSession'."
                        parsed == ClueCooldownRepository.DAILY_SCOPE_ID ->
                            "La valeur '$rawSession' est la sentinelle réservée au bucket quotidien " +
                                "et ne peut pas être utilisée comme identifiant de session."
                        else -> null
                    }
                if (detail != null) {
                    call.respondProblem(
                        status = HttpStatusCode.BadRequest,
                        title = "Identifiant de session invalide",
                        type = INVALID_SESSION_ID_TYPE,
                        detail = detail,
                    )
                    return@get
                }
                parsed
            }

        // Only game-api turns an unknown id into a grid; everyone else reads existing ones (ADR-0128 §3).
        val mayGenerate = serviceTokenMatches(wordValidateServiceToken, call.request.headers["X-Service-Token"])
        val found =
            withContext(Dispatchers.IO) {
                findPuzzle.find(puzzleId)
                    ?: if (mayGenerate) loadOrGenerate.execute(puzzleId, width, height, sessionId)?.let { FoundPuzzle.Live(it) } else null
            }
        if (found is FoundPuzzle.Erased) {
            call.respondProblem(
                status = HttpStatusCode.Gone,
                title = "Grille supprimée",
                type = PUZZLE_REMOVED_TYPE,
                detail = "Cette grille a été supprimée.",
            )
            return@get
        }
        if (found == null && !mayGenerate) {
            call.respondProblem(
                status = HttpStatusCode.NotFound,
                title = "Grille introuvable",
                type = PUZZLE_NOT_FOUND_TYPE,
                detail = "Aucune grille ne porte cet identifiant.",
            )
            return@get
        }
        if (found !is FoundPuzzle.Live) {
            log.warn("puzzle_generation_failed puzzle_id={}", puzzleId)
            call.respondProblem(
                status = HttpStatusCode.UnprocessableEntity,
                title = "Échec de la génération de grille",
                type = PUZZLE_GENERATION_FAILED_TYPE,
                detail = "Le générateur n'a pas pu satisfaire les contraintes demandées.",
            )
            return@get
        }
        val stored = found.stored
        // Neither a browser nor a service worker may keep a text its author or the maintainer can erase.
        if (found.authorName != null) call.response.header(HttpHeaders.CacheControl, "private, no-store")
        val budget =
            hintBudgetFor(
                cookieVerifier = cookieVerifier,
                hintUsageRepository = hintUsageRepository,
                rawCookie = call.request.cookies[SESSION_COOKIE_NAME],
                puzzleId = puzzleId,
                hintsAllowed = stored.hintsAllowed,
                now = clock.instant(),
            )
        val secondsUntilNextVerify =
            verifyCooldownFor(
                cookieVerifier = cookieVerifier,
                verifyUsageRepository = verifyUsageRepository,
                rawCookie = call.request.cookies[SESSION_COOKIE_NAME],
                puzzleId = puzzleId,
                now = clock.instant(),
            )
        val custom = withContext(Dispatchers.IO) { customPuzzles?.find(puzzleId) }
        call.respond(
            mapper.toApi(
                grid = stored.grid,
                puzzleId = puzzleId,
                createdAt = stored.createdAt,
                hintsAllowed = stored.hintsAllowed,
                hintsRemaining = budget.tokensRemaining,
                secondsUntilNextHint = budget.secondsUntilNextHint?.toInt(),
                secondsUntilNextVerify = secondsUntilNextVerify,
                title = stored.title,
                language = stored.language,
                custom = custom?.let { CustomPuzzleSettingsDto(it.confirmWords) },
                authored = found.authorName?.let(::AuthoredPuzzleInfoDto),
            ),
        )
    }

    post("/v1/puzzles/{puzzleId}/hints") {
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

        val rawCookie = call.request.cookies[SESSION_COOKIE_NAME]
        val cached =
            cookieVerifier.verify(rawCookie) ?: run {
                call.respondProblem(
                    status = HttpStatusCode.Unauthorized,
                    title = "Authentification requise",
                    type = AUTH_REQUIRED_TYPE,
                    detail = "Cette action nécessite une session valide.",
                )
                return@post
            }

        if (HINT_CAPABILITY !in cached.capabilities) {
            call.respondProblem(
                status = HttpStatusCode.Forbidden,
                title = "Accès refusé",
                type = FORBIDDEN_TYPE,
                detail = "Les indices nécessitent un compte joueur.",
            )
            return@post
        }

        val body =
            try {
                call.receive<RevealCellHintRequest>()
            } catch (e: SerializationException) {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Corps de requête invalide",
                    type = INVALID_REQUEST_BODY_TYPE,
                    detail = e.message ?: "request body could not be deserialized as RevealCellHintRequest",
                )
                return@post
            }

        val axis = wordAxisOf(body.direction)
        if (axis == null) {
            call.respondProblem(
                status = HttpStatusCode.BadRequest,
                title = "Coordonnées invalides",
                type = INVALID_COORD_TYPE,
                detail = "direction must be 'across' or 'down'; got '${body.direction}'",
            )
            return@post
        }

        val outcome =
            hintWriteCoordinator.withUserLock(cached.userId) { conn ->
                val fresh = cookieVerifier.verifyFresh(rawCookie)
                if (fresh == null || fresh.userId != cached.userId) {
                    RevealCellHintOutcome.SessionRevoked
                } else {
                    withContext(Dispatchers.IO) {
                        revealCellHint.execute(conn, puzzleId, fresh.userId, body.row, body.column, axis)
                    }
                }
            }

        when (outcome) {
            is RevealCellHintOutcome.Granted ->
                call.respond(
                    RevealCellHintResult(
                        cells =
                            outcome.cells.map {
                                RevealedCellDto(row = it.row, column = it.column, letter = it.letter.toString())
                            },
                        hintsRemaining = outcome.hintsRemaining,
                        secondsUntilNextHint = outcome.secondsUntilNextHint?.toInt().toNullableIntWire(),
                    ),
                )
            is RevealCellHintOutcome.PuzzleNotFound ->
                call.respondProblem(
                    status = HttpStatusCode.NotFound,
                    title = "Grille introuvable",
                    type = PUZZLE_NOT_FOUND_TYPE,
                    detail = "Aucune grille pour l'identifiant '$puzzleId'.",
                )
            is RevealCellHintOutcome.BudgetExhausted ->
                call.respondProblem(
                    status = HttpStatusCode.TooManyRequests,
                    title = "Quota d'indices épuisé",
                    type = HINT_BUDGET_EXHAUSTED_TYPE,
                    detail = "Le quota d'indices pour cette grille a déjà été atteint.",
                )
            is RevealCellHintOutcome.InvalidCoord ->
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Coordonnées invalides",
                    type = INVALID_COORD_TYPE,
                    detail = outcome.reason,
                )
            is RevealCellHintOutcome.SessionRevoked ->
                call.respondProblem(
                    status = HttpStatusCode.Unauthorized,
                    title = "Session expirée",
                    type = AUTH_REQUIRED_TYPE,
                    detail = "Votre session a été invalidée.",
                )
        }
    }

    // ADR-0099: per-cell verification, gated by a 30-min per-(puzzle, user) cooldown; auth mirrors /hints.
    post("/v1/puzzles/{puzzleId}/verify") {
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

        val rawCookie = call.request.cookies[SESSION_COOKIE_NAME]
        val cached =
            cookieVerifier.verify(rawCookie) ?: run {
                call.respondProblem(
                    status = HttpStatusCode.Unauthorized,
                    title = "Authentification requise",
                    type = AUTH_REQUIRED_TYPE,
                    detail = "Cette action nécessite une session valide.",
                )
                return@post
            }

        val body =
            try {
                call.receive<VerifyGridRequest>()
            } catch (e: SerializationException) {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Corps de requête invalide",
                    type = INVALID_REQUEST_BODY_TYPE,
                    detail = e.message ?: "request body could not be deserialized as VerifyGridRequest",
                )
                return@post
            }

        val inputs = body.cells.map { FilledCellInput(it.row, it.column, it.letter) }

        // Reuses the hint coordinator: its per-user advisory lock is not hint-specific, only user-keyed.
        val outcome =
            hintWriteCoordinator.withUserLock(cached.userId) { conn ->
                val fresh = cookieVerifier.verifyFresh(rawCookie)
                if (fresh == null || fresh.userId != cached.userId) {
                    VerifyGridOutcome.SessionRevoked
                } else {
                    withContext(Dispatchers.IO) {
                        verifyGrid.execute(conn, puzzleId, fresh.userId, inputs)
                    }
                }
            }

        when (outcome) {
            is VerifyGridOutcome.Verified ->
                call.respond(
                    VerifyGridResponse(
                        cells = outcome.cells.map { VerifyCellVerdictDto(it.row, it.column, it.correct) },
                        secondsUntilNextVerify = outcome.secondsUntilNextVerify.toInt(),
                    ),
                )
            is VerifyGridOutcome.CooldownActive ->
                call.respondProblem(
                    status = HttpStatusCode.TooManyRequests,
                    title = "Vérification en cooldown",
                    type = VERIFY_COOLDOWN_ACTIVE_TYPE,
                    detail = "Vous devez attendre avant de vérifier à nouveau cette grille.",
                    secondsUntilNextVerify = outcome.secondsUntilNextVerify.toInt(),
                )
            is VerifyGridOutcome.PuzzleNotFound ->
                call.respondProblem(
                    status = HttpStatusCode.NotFound,
                    title = "Grille introuvable",
                    type = PUZZLE_NOT_FOUND_TYPE,
                    detail = "Aucune grille pour l'identifiant '$puzzleId'.",
                )
            is VerifyGridOutcome.InvalidCoord ->
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Coordonnées invalides",
                    type = INVALID_COORD_TYPE,
                    detail = outcome.reason,
                )
            is VerifyGridOutcome.SessionRevoked ->
                call.respondProblem(
                    status = HttpStatusCode.Unauthorized,
                    title = "Session expirée",
                    type = AUTH_REQUIRED_TYPE,
                    detail = "Votre session a été invalidée.",
                )
        }
    }

    post("/v1/puzzles/{puzzleId}/validate") {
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

        val body =
            try {
                call.receive<ValidatePuzzleRequest>()
            } catch (e: SerializationException) {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Corps de requête invalide",
                    type = INVALID_REQUEST_BODY_TYPE,
                    detail = e.message ?: "request body could not be deserialized as ValidatePuzzleRequest",
                )
                return@post
            }

        val inputs = body.filledCells.map { FilledCellInput(it.row, it.column, it.letter) }
        when (val outcome = withContext(Dispatchers.IO) { validatePuzzle.execute(puzzleId, inputs) }) {
            is ValidatePuzzleOutcome.Result ->
                call.respond(ValidatePuzzleResult(solved = outcome.solved))
            is ValidatePuzzleOutcome.PuzzleNotFound ->
                call.respondProblem(
                    status = HttpStatusCode.NotFound,
                    title = "Grille introuvable",
                    type = PUZZLE_NOT_FOUND_TYPE,
                    detail = "Aucune grille pour l'identifiant '$puzzleId'.",
                )
            is ValidatePuzzleOutcome.RequestInvalid ->
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Requête de validation invalide",
                    type = INVALID_VALIDATE_REQUEST_TYPE,
                    detail = outcome.reason,
                )
        }
    }

    // Internal per-word oracle (ADR-0084). Token-gated first so an unauthenticated caller learns nothing, not even puzzle existence.
    post("/v1/puzzles/{puzzleId}/validate-word") {
        if (!serviceTokenMatches(wordValidateServiceToken, call.request.headers["X-Service-Token"])) {
            call.respondServiceAuthRequired("validate-word", log)
            return@post
        }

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

        val body =
            try {
                call.receive<ValidateWordRequest>()
            } catch (e: SerializationException) {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Corps de requête invalide",
                    type = INVALID_REQUEST_BODY_TYPE,
                    detail = e.message ?: "request body could not be deserialized as ValidateWordRequest",
                )
                return@post
            }

        val inputs = body.cells.map { FilledCellInput(it.row, it.column, it.letter) }
        when (val outcome = withContext(Dispatchers.IO) { validateWord.execute(puzzleId, inputs) }) {
            is ValidateWordOutcome.Result ->
                call.respond(ValidateWordResult(correct = outcome.correct))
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

    // Internal plaintext answer-word resolver (ADR-0111). Token-gated first so an unauthenticated caller learns nothing, not even puzzle existence.
    post("/v1/puzzles/{puzzleId}/resolve-word") {
        if (!serviceTokenMatches(wordValidateServiceToken, call.request.headers["X-Service-Token"])) {
            call.respondServiceAuthRequired("resolve-word", log)
            return@post
        }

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

        val body =
            try {
                call.receive<ResolveWordRequest>()
            } catch (e: SerializationException) {
                call.respondProblem(
                    status = HttpStatusCode.BadRequest,
                    title = "Corps de requête invalide",
                    type = INVALID_REQUEST_BODY_TYPE,
                    detail = e.message ?: "request body could not be deserialized as ResolveWordRequest",
                )
                return@post
            }

        when (val outcome = withContext(Dispatchers.IO) { resolveWord.execute(puzzleId, body.clueText) }) {
            is ResolveWordOutcome.Resolved ->
                call.respond(ResolveWordResult(word = outcome.word))
            is ResolveWordOutcome.ClueNotFound ->
                call.respondProblem(
                    status = HttpStatusCode.NotFound,
                    title = "Indice introuvable sur la grille",
                    type = CLUE_NOT_ON_PUZZLE_TYPE,
                    detail = "Aucun mot placé pour cet indice sur la grille '$puzzleId'.",
                )
        }
    }
}

// RFC 7232 §3.2 weak comparison: intermediaries (edge compression) rewrite our strong ETag to W/"<id>" in transit.
private fun ifNoneMatchMatches(
    headerValue: String?,
    etag: String,
): Boolean = headerValue?.split(',')?.any { it.trim().removePrefix("W/") == etag } ?: false

private fun publicCacheControlUntilUtcMidnight(now: Instant): String {
    val nextMidnight =
        LocalDate
            .ofInstant(now, ZoneOffset.UTC)
            .plusDays(1)
            .atStartOfDay(ZoneOffset.UTC)
            .toInstant()
    val seconds = maxOf(1L, Duration.between(now, nextMidnight).seconds)
    // Not no-cache: RFC 9111 binds it on shared caches too — CF answered REVALIDATED, never HIT (ADR-0089 §3 amendment).
    return "public, max-age=0, must-revalidate, s-maxage=$seconds"
}

// Strong daily validator (ADR-0089 §7): the id covers regeneration (fresh UUID per ADR-0081); the clue-content hash covers in-place corrections (ADR-0108) that keep the id — which a bare "<puzzleId>" etag silently 304'd.
internal fun dailyEtagOf(
    puzzleId: UUID,
    grid: Grid,
): String {
    val content =
        grid.placements.joinToString("") { p ->
            "${p.cluePosition.row.value},${p.cluePosition.column.value}${p.direction}${p.word.text}${p.chosenClue.text}"
        }
    val digest = MessageDigest.getInstance("SHA-256").digest(content.toByteArray(Charsets.UTF_8))
    val hex = digest.joinToString("") { "%02x".format(it) }
    return "\"$puzzleId-${hex.take(16)}\""
}

// Strong list validator (ADR-0089 §3): hasMore is hashed too because a backfilled older date can flip it without changing the visible ids.
private fun listEtagOf(
    ids: List<UUID>,
    hasMore: Boolean,
): String {
    val input = ids.joinToString(",") + "|hasMore=$hasMore"
    val digest = MessageDigest.getInstance("SHA-256").digest(input.toByteArray(Charsets.UTF_8))
    val hex = digest.joinToString("") { "%02x".format(it) }
    return "\"${hex.take(16)}\""
}

// Constant-time equality; false when either side is unset so a missing WORD_VALIDATE_SERVICE_TOKEN degrades closed (ADR-0084).
private fun serviceTokenMatches(
    expected: String?,
    provided: String?,
): Boolean {
    if (expected.isNullOrEmpty() || provided.isNullOrEmpty()) return false
    return MessageDigest.isEqual(
        expected.toByteArray(Charsets.UTF_8),
        provided.toByteArray(Charsets.UTF_8),
    )
}

private suspend fun hintBudgetFor(
    cookieVerifier: CookieVerifier,
    hintUsageRepository: HintUsageRepository,
    rawCookie: String?,
    puzzleId: UUID,
    hintsAllowed: Int,
    now: Instant,
): HintBudgetCalculator.View {
    // Anonymous callers never persist a bucket, so they always read a full one with no countdown.
    val who = cookieVerifier.verify(rawCookie) ?: return HintBudgetCalculator.View(hintsAllowed, null)
    return withContext(Dispatchers.IO) {
        hintUsageRepository.budgetFor(
            puzzleId,
            who.userId,
            hintsAllowed,
            RevealCellHintUseCase.HINT_REFILL_INTERVAL,
            now,
        )
    }
}

// Server-authoritative verify cooldown for the puzzle GET (ADR-0099): null when anonymous or no cooldown is active, else the remaining seconds so the client renders the countdown on load.
private suspend fun verifyCooldownFor(
    cookieVerifier: CookieVerifier,
    verifyUsageRepository: VerifyUsageRepository,
    rawCookie: String?,
    puzzleId: UUID,
    now: Instant,
): Int? {
    val who = cookieVerifier.verify(rawCookie) ?: return null
    val cooldown = withContext(Dispatchers.IO) { verifyUsageRepository.cooldownFor(puzzleId, who.userId, now) }
    return cooldown.secondsUntilNextVerify.takeIf { it > 0 }?.toInt()
}

private sealed interface DimensionParse {
    data class Ok(
        val value: Int?,
    ) : DimensionParse

    data class Invalid(
        val detail: String,
    ) : DimensionParse
}

private fun parseDimension(
    raw: String?,
    name: String,
): DimensionParse {
    if (raw == null) return DimensionParse.Ok(null)
    val parsed =
        raw.toIntOrNull()
            ?: return DimensionParse.Invalid(
                "Query parameter '$name' must be an integer, was '$raw'.",
            )
    if (parsed !in PUZZLE_MIN_DIMENSION..PUZZLE_MAX_DIMENSION) {
        return DimensionParse.Invalid(
            "Query parameter '$name' must be between $PUZZLE_MIN_DIMENSION and " +
                "$PUZZLE_MAX_DIMENSION inclusive, was $parsed.",
        )
    }
    return DimensionParse.Ok(parsed)
}

private sealed interface DateParse {
    data class Ok(
        val value: LocalDate?,
    ) : DateParse

    data class Invalid(
        val detail: String,
    ) : DateParse
}

private fun parseOptionalDate(
    raw: String?,
    name: String,
): DateParse {
    if (raw.isNullOrBlank()) return DateParse.Ok(null)
    return try {
        DateParse.Ok(LocalDate.parse(raw))
    } catch (_: DateTimeParseException) {
        DateParse.Invalid(
            "Le paramètre $name doit être au format ISO-8601 YYYY-MM-DD, reçu : '$raw'.",
        )
    }
}

// Inverse of GridToPuzzleMapper.toApiClueDirection: the wire Direction axis maps onto the domain word axis.
private fun wordAxisOf(direction: String): WordAxis? =
    when (direction) {
        "across" -> WordAxis.HORIZONTAL
        "down" -> WordAxis.VERTICAL
        else -> null
    }

internal fun parseUuid(raw: String): UUID? =
    try {
        UUID.fromString(raw)
    } catch (_: IllegalArgumentException) {
        null
    }

// Both internal endpoints (validate-word, resolve-word) sit off public ingress, so a service-token rejection means a caller's token drifted, not an attacker — log it (logs are unsampled, unlike the 10% traced spans) so a service-auth-rejection alert can fire.
private suspend fun io.ktor.server.application.ApplicationCall.respondServiceAuthRequired(
    endpoint: String,
    log: org.slf4j.Logger,
) {
    log.warn(
        "service_auth_rejected endpoint={} tokenPresent={}",
        endpoint,
        !request.headers["X-Service-Token"].isNullOrEmpty(),
    )
    respondProblem(
        status = HttpStatusCode.Unauthorized,
        title = "Authentification de service requise",
        type = SERVICE_AUTH_REQUIRED_TYPE,
        detail = "Cet endpoint interne nécessite un jeton de service valide.",
    )
}

internal suspend fun io.ktor.server.application.ApplicationCall.respondProblem(
    status: HttpStatusCode,
    title: String,
    type: String,
    detail: String?,
    secondsUntilNextVerify: Int? = null,
    errors: List<AuthoredEntryErrorDto>? = null,
    leftOutEntryIndexes: List<Int>? = null,
) {
    val problem =
        ProblemDetails(
            type = type,
            title = title,
            status = status.value,
            detail = detail,
            instance = request.local.uri,
            secondsUntilNextVerify = secondsUntilNextVerify,
            errors = errors,
            leftOutEntryIndexes = leftOutEntryIndexes,
        )
    respondText(
        text = Json.encodeToString(ProblemDetails.serializer(), problem),
        contentType = ContentType.parse("application/problem+json"),
        status = status,
    )
}
