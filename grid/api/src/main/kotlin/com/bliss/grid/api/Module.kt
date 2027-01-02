package com.bliss.grid.api

import com.bliss.grid.api.auth.SessionMiddleware
import com.bliss.grid.api.infrastructure.Database
import com.bliss.grid.api.routes.authoredPuzzles
import com.bliss.grid.api.routes.blocklistCorrections
import com.bliss.grid.api.routes.correctionPreview
import com.bliss.grid.api.routes.correctionReverse
import com.bliss.grid.api.routes.corrections
import com.bliss.grid.api.routes.customPuzzles
import com.bliss.grid.api.routes.dailySolution
import com.bliss.grid.api.routes.deleteSession
import com.bliss.grid.api.routes.health
import com.bliss.grid.api.routes.puzzleModeration
import com.bliss.grid.api.routes.puzzles
import com.bliss.grid.api.routes.respondProblem
import com.bliss.grid.api.routes.smallDaily
import com.bliss.grid.api.routes.wordClues
import com.bliss.grid.api.routes.words
import com.bliss.grid.application.analytics.AnalyticsEventSink
import com.bliss.grid.application.auth.CookieVerifier
import com.bliss.grid.application.correction.BlocklistPreviewQuery
import com.bliss.grid.application.correction.CorrectClueInGridUseCase
import com.bliss.grid.application.correction.CorrectionPreviewQuery
import com.bliss.grid.application.correction.CorrectionRepository
import com.bliss.grid.application.correction.FindClueWordUseCase
import com.bliss.grid.application.correction.ListWordCluesUseCase
import com.bliss.grid.application.correction.RecordCorrectionUseCase
import com.bliss.grid.application.correction.ReverseCorrectionUseCase
import com.bliss.grid.application.puzzle.AuthoredPuzzleRepository
import com.bliss.grid.application.puzzle.CheckCustomWordUseCase
import com.bliss.grid.application.puzzle.CreateAuthoredPuzzleUseCase
import com.bliss.grid.application.puzzle.CreateCustomPuzzleUseCase
import com.bliss.grid.application.puzzle.CustomPuzzleRepository
import com.bliss.grid.application.puzzle.DailyPuzzleSelector
import com.bliss.grid.application.puzzle.DeleteSessionUseCase
import com.bliss.grid.application.puzzle.EraseUserDataUseCase
import com.bliss.grid.application.puzzle.FindPuzzleUseCase
import com.bliss.grid.application.puzzle.GeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.GenerationSlots
import com.bliss.grid.application.puzzle.HintUsageRepository
import com.bliss.grid.application.puzzle.HintWriteCoordinator
import com.bliss.grid.application.puzzle.ListDailyPuzzlesUseCase
import com.bliss.grid.application.puzzle.LoadOrGeneratePuzzleUseCase
import com.bliss.grid.application.puzzle.PUZZLE_BEST_OF_N
import com.bliss.grid.application.puzzle.PuzzleReportRepository
import com.bliss.grid.application.puzzle.ReadCustomSolutionUseCase
import com.bliss.grid.application.puzzle.ReadDailySolutionUseCase
import com.bliss.grid.application.puzzle.ResolveWordUseCase
import com.bliss.grid.application.puzzle.RevealCellHintUseCase
import com.bliss.grid.application.puzzle.ValidatePuzzleUseCase
import com.bliss.grid.application.puzzle.ValidateWordUseCase
import com.bliss.grid.application.puzzle.VerifyGridUseCase
import com.bliss.grid.application.puzzle.VerifyUsageRepository
import com.bliss.grid.application.puzzle.defaultPuzzleConstraints
import com.bliss.grid.application.words.SampleWordsUseCase
import com.bliss.grid.application.words.VerifySampleWordUseCase
import com.bliss.grid.domain.authoring.AuthorGridGenerator
import com.bliss.grid.domain.generation.ClueCooldownRepository
import com.bliss.grid.infrastructure.analytics.MatomoAnalyticsAdapter
import com.bliss.grid.infrastructure.analytics.NoopAnalyticsAdapter
import com.bliss.grid.infrastructure.auth.HttpCookieVerifier
import com.bliss.grid.infrastructure.events.MaxDeliveriesDlqRepublisher
import com.bliss.grid.infrastructure.events.NatsConnectionFactory
import com.bliss.grid.infrastructure.events.UserEventSubscribers
import com.bliss.grid.infrastructure.layouts.ResourceLayoutLibrary
import com.bliss.grid.infrastructure.persistence.CorrectionAwareWordRepository
import com.bliss.grid.infrastructure.persistence.CsvWordRepository
import com.bliss.grid.infrastructure.persistence.DailyPuzzleStore
import com.bliss.grid.infrastructure.persistence.InMemoryAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryBlocklistPreviewQuery
import com.bliss.grid.infrastructure.persistence.InMemoryClueCooldownRepository
import com.bliss.grid.infrastructure.persistence.InMemoryCorrectionPreviewQuery
import com.bliss.grid.infrastructure.persistence.InMemoryCorrectionRepository
import com.bliss.grid.infrastructure.persistence.InMemoryCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintUsageRepository
import com.bliss.grid.infrastructure.persistence.InMemoryHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleReportRepository
import com.bliss.grid.infrastructure.persistence.InMemoryPuzzleRepository
import com.bliss.grid.infrastructure.persistence.InMemoryVerifyUsageRepository
import com.bliss.grid.infrastructure.persistence.PostgresAuthoredPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresBlocklistPreviewQuery
import com.bliss.grid.infrastructure.persistence.PostgresClueCooldownRepository
import com.bliss.grid.infrastructure.persistence.PostgresCorrectionPreviewQuery
import com.bliss.grid.infrastructure.persistence.PostgresCorrectionRepository
import com.bliss.grid.infrastructure.persistence.PostgresCustomPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresHintUsageRepository
import com.bliss.grid.infrastructure.persistence.PostgresHintWriteCoordinator
import com.bliss.grid.infrastructure.persistence.PostgresPuzzleReportRepository
import com.bliss.grid.infrastructure.persistence.PostgresPuzzleRepository
import com.bliss.grid.infrastructure.persistence.PostgresVerifyUsageRepository
import com.bliss.grid.infrastructure.words.HmacAnswerTokenMinter
import com.fasterxml.uuid.Generators
import io.ktor.client.HttpClient
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpMethod
import io.ktor.http.HttpStatusCode
import io.ktor.http.URLDecodeException
import io.ktor.serialization.kotlinx.json.json
import io.ktor.server.application.Application
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.ApplicationStopped
import io.ktor.server.application.install
import io.ktor.server.plugins.BadRequestException
import io.ktor.server.plugins.callid.CallId
import io.ktor.server.plugins.callid.callIdMdc
import io.ktor.server.plugins.calllogging.CallLogging
import io.ktor.server.plugins.contentnegotiation.ContentNegotiation
import io.ktor.server.plugins.cors.routing.CORS
import io.ktor.server.plugins.defaultheaders.DefaultHeaders
import io.ktor.server.plugins.statuspages.StatusPages
import io.ktor.server.request.ContentTransformationException
import io.ktor.server.routing.routing
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import org.slf4j.event.Level
import kotlin.random.Random

/** Wires CORS, content negotiation (JSON), call logging, RFC 7807 errors, and routes. */
fun Application.module() {
    // Apply Flyway migrations against the CNPG-backed database (ADR-0013 §6,
    // ADR-0009). No-op when DATABASE_URL is unset (local dev, CI smoke tests).
    Database.start()

    install(CORS) {
        // Browsers block `https://wordsparrow.io` → `https://api.wordsparrow.io` without these headers; the allowlist below names every origin that may call grid.
        allowMethod(HttpMethod.Get)
        allowMethod(HttpMethod.Options) // preflight
        // POST is a CORS-simple method but Ktor only echoes it in Allow-Methods when allowMethod() is called explicitly.
        allowMethod(HttpMethod.Post)
        // (ADR-0025 §5). Methods stay explicit — credentialed CORS forbids wildcard methods.
        allowMethod(HttpMethod.Delete)
        allowMethod(HttpMethod.Put)

        // Explicit header allowlist reverting ADR-0034's wildcard — the deliberate defense-in-depth narrowing ADR-0077 requires now that /hints is credentialed.
        allowHeader(HttpHeaders.ContentType) // hint/validate POSTs send application/json
        allowHeader("X-Request-Id") // correlation ID the grid client sets in onRequest
        allowHeader("traceparent") // OTel browser SDK (ADR-0033) attaches these per fetch
        allowHeader("tracestate")

        // Production frontends (Cloudflare Pages serving wordsparrow.io).
        allowHost("wordsparrow.io", schemes = listOf("https"))
        allowHost("www.wordsparrow.io", schemes = listOf("https"))

        // Local dev — Vite default port 5173 (frontend/vite.config.ts has no server block override).
        allowHost("localhost:5173", schemes = listOf("http"))

        // Credentialed so the __Secure-ws_session cookie rides /hints — ADR-0077.
        allowCredentials = true
        maxAgeInSeconds = 86400 // cache preflight for 24h

        // allowNonSimpleContentTypes: application/json is non-simple so Ktor would 403 the actual request without this flag.
        allowNonSimpleContentTypes = true
    }

    install(ContentNegotiation) {
        json(
            Json {
                prettyPrint = false
                ignoreUnknownKeys = true
                explicitNulls = false
            },
        )
    }

    // Must install before CallLogging so callIdMdc binding is in scope for the access log.
    install(CallId) {
        header("X-Request-Id")
        generate {
            java.util.UUID
                .randomUUID()
                .toString()
        }
        verify { it.isNotEmpty() && it.length <= 128 }
        replyToHeader("X-Request-Id")
    }

    install(CallLogging) {
        level = Level.INFO
        callIdMdc("correlation_id")
    }

    install(DefaultHeaders) {
        header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        header("X-Content-Type-Options", "nosniff")
        header("Referrer-Policy", "strict-origin-when-cross-origin")
        header("X-Frame-Options", "DENY")
        header(HttpHeaders.Server, "WordSparrow")
        header("Timing-Allow-Origin", "https://wordsparrow.io, https://www.wordsparrow.io")
    }

    install(StatusPages) {
        // RFC 7807 catch-all per ADR-0003 §6.
        exception<Throwable> { call, cause ->
            LoggerFactory.getLogger("com.bliss.grid.api.Module").error("event=unhandled_exception", cause)
            call.respondProblem(
                status = HttpStatusCode.InternalServerError,
                title = "Erreur interne du serveur",
                type = "about:blank",
                detail = "La requête n'a pas pu aboutir.",
            )
        }
        exception<BadRequestException> { call, _ -> call.respondUnreadable() }
        exception<ContentTransformationException> { call, _ -> call.respondUnreadable() }
        exception<URLDecodeException> { call, _ -> call.respondUnreadable() }
    }

    val version =
        environment.config
            .propertyOrNull("ktor.application.version")
            ?.getString()
            ?: System.getProperty("grid.api.version")
            ?: "unknown"

    // Corrections overlay (ADR-0108): active corrections are applied to the corpus at generation time.
    val correctionRepository: CorrectionRepository =
        when (val ds = Database.dataSource()) {
            null -> InMemoryCorrectionRepository()
            else -> PostgresCorrectionRepository(ds)
        }
    val corpusRepository = CsvWordRepository.frenchCorpus()
    val wordRepository = CorrectionAwareWordRepository(corpusRepository) { correctionRepository.active() }
    // Env override lets the test suite drop to 1 (best-of-16 would run every route test 16x).
    val bestOfN = System.getenv("PUZZLE_BEST_OF_N")?.toIntOrNull() ?: PUZZLE_BEST_OF_N
    val generatePuzzle =
        GeneratePuzzleUseCase(wordRepository, defaultPuzzleConstraints(), bestOfN = bestOfN, layoutLibrary = ResourceLayoutLibrary())
    // Base corpus (not the overlay): the last-clue guard folds the in-txn active corrections itself (ADR-0108 §2).
    val recordCorrection = RecordCorrectionUseCase(correctionRepository, corpusRepository)
    // Base corpus: the picker shows every clue the word carries, including the reported one (ADR-0108 amendment).
    val listWordClues = ListWordCluesUseCase(corpusRepository)
    // Blocklist impact preview (ADR-0110 §4): counts affected stored grids; in-memory returns zeros without a DB.
    val blocklistPreviewQuery: BlocklistPreviewQuery =
        when (val ds = Database.dataSource()) {
            null -> InMemoryBlocklistPreviewQuery()
            else -> PostgresBlocklistPreviewQuery(ds)
        }
    // Corriger impact preview (ADR-0108): counts affected stored grids by clue; in-memory returns zeros without a DB.
    val correctionPreviewQuery: CorrectionPreviewQuery =
        when (val ds = Database.dataSource()) {
            null -> InMemoryCorrectionPreviewQuery()
            else -> PostgresCorrectionPreviewQuery(ds)
        }
    // ADR-0076: prod injects GRID_TEASER_TOKEN_KEY via a k8s Secret; dev falls back to a fixed key.
    val teaserTokenKey =
        System.getenv("GRID_TEASER_TOKEN_KEY")?.takeIf { it.isNotBlank() } ?: DEV_TEASER_TOKEN_KEY
    val tokenMinter = HmacAnswerTokenMinter(teaserTokenKey)
    val sampleWords = SampleWordsUseCase(wordRepository, Random.Default, tokenMinter)
    val verifySampleWord = VerifySampleWordUseCase(tokenMinter)

    // Pick adapters on the live DataSource: production has DATABASE_URL set
    // (Helm chart guarantees it) and gets the durable Postgres path. Local
    // dev / route tests run without a DB and use the in-memory pair so the
    // wire path stays exercisable without spinning up Testcontainers.
    val puzzleDataSource = Database.dataSource()
    val puzzleRepository: DailyPuzzleStore
    val customPuzzleRepository: CustomPuzzleRepository
    val hintUsageRepository: HintUsageRepository
    val hintWriteCoordinator: HintWriteCoordinator
    if (puzzleDataSource == null) {
        val inMemory = InMemoryPuzzleRepository()
        puzzleRepository = inMemory
        customPuzzleRepository = InMemoryCustomPuzzleRepository(inMemory)
        hintUsageRepository = InMemoryHintUsageRepository()
        hintWriteCoordinator = InMemoryHintWriteCoordinator()
    } else {
        val postgres = PostgresPuzzleRepository(puzzleDataSource)
        puzzleRepository = postgres
        customPuzzleRepository = PostgresCustomPuzzleRepository(puzzleDataSource, postgres)
        hintUsageRepository = PostgresHintUsageRepository(puzzleDataSource)
        hintWriteCoordinator = PostgresHintWriteCoordinator(puzzleDataSource)
    }
    val (authoredPuzzleRepository: AuthoredPuzzleRepository, puzzleReportRepository: PuzzleReportRepository) =
        when (puzzleDataSource) {
            null -> InMemoryAuthoredPuzzleRepository().let { it to InMemoryPuzzleReportRepository(it) }
            else -> PostgresAuthoredPuzzleRepository(puzzleDataSource) to PostgresPuzzleReportRepository(puzzleDataSource)
        }
    val verifyUsageRepository: VerifyUsageRepository =
        when (puzzleDataSource) {
            null -> InMemoryVerifyUsageRepository()
            else -> PostgresVerifyUsageRepository(puzzleDataSource)
        }
    // Fire-and-forget analytics scope (ADR-0025). Cancelled on app stop so in-flight
    // posts don't outlive the JVM. The adapter falls back to a no-op when MATOMO_URL /
    // MATOMO_SITE_ID / MATOMO_ID_SALT are unset, so dev / staging / pre-Matomo prod work
    // unchanged.
    val analyticsScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    monitor.subscribe(ApplicationStopped) { analyticsScope.cancel() }
    val analyticsEventSink: AnalyticsEventSink = createAnalyticsEventSink(analyticsScope)

    val identityApiBaseUrl =
        environment.config
            .propertyOrNull("identity.apiBaseUrl")
            ?.getString()
            ?.takeIf { it.isNotBlank() }
            ?: System.getenv("IDENTITY_API_BASE_URL")?.takeIf { it.isNotBlank() }
            ?: "http://wordsparrow-identity-api.wordsparrow:8082"

    val verifierHttpClient = HttpClient()
    monitor.subscribe(ApplicationStopped) { verifierHttpClient.close() }
    val cookieVerifier: CookieVerifier = HttpCookieVerifier(verifierHttpClient, identityApiBaseUrl)

    // Stashes the verified caller + capabilities on call attributes for the correction guard (ADR-0108); auth-optional.
    install(SessionMiddleware) { verify = cookieVerifier::verify }

    // Clue cooldown (ADR-0031). On by default — set GRID_CLUE_COOLDOWN_ENABLED=false
    // to disable the wiring at the kill-switch level (use case sees null repo,
    // route still parses X-Session-Id but the cooldown read/write path is
    // bypassed). Flag retirement: 2026-09-01.
    val cooldownRepository: ClueCooldownRepository? =
        if (System.getenv("GRID_CLUE_COOLDOWN_ENABLED")?.toBooleanStrictOrNull() != false) {
            when (val ds = Database.dataSource()) {
                null -> InMemoryClueCooldownRepository()
                else -> PostgresClueCooldownRepository(ds)
            }
        } else {
            null
        }

    // NATS JetStream subscribers (ADR-0049); gated on NATS_URL so the service boots without a NATS server.
    val moduleLog = LoggerFactory.getLogger("com.bliss.grid.api.Module")
    val eraseUserData =
        EraseUserDataUseCase(
            hintUsageRepository,
            verifyUsageRepository,
            customPuzzleRepository,
            authoredPuzzleRepository,
            cooldownRepository,
        )
    val natsUrl = System.getenv("NATS_URL")?.takeIf { it.isNotBlank() }
    if (natsUrl != null) {
        runCatching { NatsConnectionFactory(natsUrl).connect() }
            .onSuccess { (natsConnection, jetStream) ->
                val userEventSubscribers = UserEventSubscribers(jetStream, eraseUserData)
                userEventSubscribers.start()
                val dlqRepublisher =
                    MaxDeliveriesDlqRepublisher(
                        connection = natsConnection,
                        jetStreamManagement = natsConnection.jetStreamManagement(),
                        streamName = MaxDeliveriesDlqRepublisher.USER_EVENTS_STREAM,
                        consumerNames = listOf("grid-user-deleted"),
                    )
                dlqRepublisher.start()
                monitor.subscribe(ApplicationStopped) {
                    dlqRepublisher.close()
                    userEventSubscribers.close()
                    natsConnection.close()
                }
                moduleLog.info("grid-api NATS subscribers started against {}", natsUrl)
            }.onFailure { cause ->
                moduleLog.warn("grid-api NATS connection failed at {}; continuing without subscribers", natsUrl, cause)
            }
    } else {
        moduleLog.info("grid-api NATS subscribers disabled (NATS_URL unset)")
    }

    val cooldownMax =
        System.getenv("GRID_CLUE_COOLDOWN_MAX")?.toIntOrNull()
            ?: LoadOrGeneratePuzzleUseCase.DEFAULT_COOLDOWN_MAX

    val loadOrGenerate =
        LoadOrGeneratePuzzleUseCase(
            puzzleRepository = puzzleRepository,
            generatePuzzle = generatePuzzle,
            analyticsEventSink = analyticsEventSink,
            cooldownRepository = cooldownRepository,
            cooldownMax = cooldownMax,
        )
    val clock = java.time.Clock.systemUTC()
    val revealCellHint =
        RevealCellHintUseCase(puzzleRepository, hintUsageRepository, analyticsEventSink = analyticsEventSink, clock = clock)
    val findPuzzle = FindPuzzleUseCase(puzzleRepository, authoredPuzzleRepository)
    val validatePuzzle = ValidatePuzzleUseCase(findPuzzle)
    val validateWord = ValidateWordUseCase(puzzleRepository)
    val resolveWord = ResolveWordUseCase(puzzleRepository)
    val findClueWord = FindClueWordUseCase(puzzleRepository) { correctionRepository.active() }
    val correctInGrid = CorrectClueInGridUseCase(findClueWord, recordCorrection, correctionPreviewQuery)
    val reverseCorrection = ReverseCorrectionUseCase(correctionRepository, findClueWord)
    val verifyGrid = VerifyGridUseCase(findPuzzle, verifyUsageRepository, clock = clock)
    val puzzleIds = Generators.timeBasedEpochGenerator()
    val generationSlots = GenerationSlots()
    val createCustomPuzzle =
        CreateCustomPuzzleUseCase(loadOrGenerate, customPuzzleRepository, hintWriteCoordinator, puzzleIds::generate, generationSlots)
    val authorGridGenerator = AuthorGridGenerator(wordRepository)
    val createAuthoredPuzzle =
        CreateAuthoredPuzzleUseCase(
            generate = { authorGridGenerator.generate(it, seed = Random.nextLong()) },
            authoredPuzzles = authoredPuzzleRepository,
            writeCoordinator = hintWriteCoordinator,
            slots = generationSlots,
            clock = clock,
            newId = puzzleIds::generate,
        )
    val deleteSession = DeleteSessionUseCase(cooldownRepository)
    val dailyPuzzleSelector = DailyPuzzleSelector()
    val listDailyPuzzles =
        ListDailyPuzzlesUseCase(
            puzzleRepository = puzzleRepository,
            dailyPuzzleSelector = dailyPuzzleSelector,
        )

    routing {
        health(version)
        puzzles(
            loadOrGenerate,
            revealCellHint,
            validatePuzzle,
            validateWord,
            resolveWord,
            verifyGrid,
            puzzleRepository = puzzleRepository,
            hintUsageRepository = hintUsageRepository,
            verifyUsageRepository = verifyUsageRepository,
            hintWriteCoordinator = hintWriteCoordinator,
            cookieVerifier = cookieVerifier,
            listDailyPuzzles = listDailyPuzzles,
            dailyPuzzleSelector = dailyPuzzleSelector,
            clock = clock,
            customPuzzles = customPuzzleRepository,
            findPuzzle = findPuzzle,
        )
        dailySolution(ReadDailySolutionUseCase(puzzleRepository, clock))
        smallDaily(
            puzzleRepository.smallDailies(),
            hintUsageRepository = hintUsageRepository,
            verifyUsageRepository = verifyUsageRepository,
            cookieVerifier = cookieVerifier,
            clock = clock,
        )
        authoredPuzzles(createAuthoredPuzzle, authoredPuzzleRepository, cookieVerifier, clock)
        puzzleModeration(authoredPuzzleRepository, puzzleReportRepository, clock = clock)
        customPuzzles(
            createCustomPuzzle,
            CheckCustomWordUseCase(customPuzzleRepository, validateWord),
            ReadCustomSolutionUseCase(customPuzzleRepository, puzzleRepository),
            customPuzzleRepository,
            cookieVerifier,
        )
        deleteSession(deleteSession)
        words(sampleWords, verifySampleWord)
        corrections(recordCorrection, correctionRepository, correctInGrid)
        wordClues(listWordClues)
        blocklistCorrections(recordCorrection, blocklistPreviewQuery)
        correctionPreview(correctionPreviewQuery, correctInGrid)
        correctionReverse(reverseCorrection::execute)
    }
}

// Dev/local/test fallback HMAC key (ADR-0076); prod overrides via GRID_TEASER_TOKEN_KEY Secret.
private const val DEV_TEASER_TOKEN_KEY = "wordsparrow-teaser-dev-key"

private val analyticsLogger = LoggerFactory.getLogger("com.bliss.grid.api.analytics")

/**
 * Returns a Matomo adapter when all three env vars are configured, otherwise a no-op.
 * Same shape as [com.bliss.game.api.module]'s helper for parity.
 */
private fun createAnalyticsEventSink(scope: CoroutineScope): AnalyticsEventSink {
    val url = System.getenv("MATOMO_URL")?.trim()?.trimEnd('/')
    val siteId = System.getenv("MATOMO_SITE_ID")?.trim()
    val salt = System.getenv("MATOMO_ID_SALT")?.trim()
    return if (!url.isNullOrBlank() && !siteId.isNullOrBlank() && !salt.isNullOrBlank() && salt.length >= 16) {
        analyticsLogger.info("Matomo analytics enabled at {} (site {})", url, siteId)
        MatomoAnalyticsAdapter(
            httpClient = HttpClient(),
            baseUrl = url,
            siteId = siteId,
            idSalt = salt,
            scope = scope,
        )
    } else {
        analyticsLogger.info("Matomo analytics disabled (missing or short MATOMO_URL/MATOMO_SITE_ID/MATOMO_ID_SALT)")
        NoopAnalyticsAdapter()
    }
}

private suspend fun ApplicationCall.respondUnreadable() =
    respondProblem(
        status = HttpStatusCode.BadRequest,
        title = "Requête invalide",
        type = "about:blank",
        detail = "La requête est illisible ou incomplète.",
    )
