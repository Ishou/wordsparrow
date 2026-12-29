package com.bliss.survey.api

import com.bliss.survey.api.auth.SessionMiddleware
import com.bliss.survey.api.config.SurveyApiConfig
import com.bliss.survey.api.dto.ProblemDetails
import com.bliss.survey.api.routes.getCurrentCampaignRoute
import com.bliss.survey.api.routes.getNextPairRoute
import com.bliss.survey.api.routes.healthRoute
import com.bliss.survey.api.routes.lemmaMetaRoute
import com.bliss.survey.api.routes.meContributionsRoute
import com.bliss.survey.api.routes.mePreferencesRoute
import com.bliss.survey.api.routes.meProgressRoute
import com.bliss.survey.api.routes.nextItemRoute
import com.bliss.survey.api.routes.signalementHistoryRoute
import com.bliss.survey.api.routes.signalementQueueRoute
import com.bliss.survey.api.routes.signalementUndoRoute
import com.bliss.survey.api.routes.submitPairRatingRoute
import com.bliss.survey.api.routes.submitRatingRoute
import com.bliss.survey.api.routes.submitSignalementRoute
import com.bliss.survey.api.routes.undoActionRoute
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
import io.ktor.server.response.respondText
import io.ktor.server.routing.routing
import kotlinx.serialization.json.Json
import org.slf4j.event.Level
import java.util.UUID

// Install order mirrors identity/api: CallId → CallLogging → DefaultHeaders → ContentNegotiation → CORS → StatusPages → SessionMiddleware.
fun Application.surveyApiModule(
    wiring: Wiring,
    config: SurveyApiConfig,
) {
    installSurveyRequestLogging()

    installSurveyDefaultHeaders()

    install(ContentNegotiation) {
        json(WIRE_JSON)
    }

    installSurveyCors(config)

    installSurveyErrorAnswers()

    install(SessionMiddleware) {
        verifySession = wiring.verifySession
    }

    monitor.subscribe(ApplicationStopped) {
        wiring.userDeletedConsumer?.stop()
        wiring.userRoleChangedConsumer?.stop()
        wiring.closeNats()
    }

    routing {
        healthRoute()
        nextItemRoute(wiring.getNextItem)
        submitRatingRoute(wiring.submitRating)
        getNextPairRoute(wiring.getNextPair)
        submitPairRatingRoute(wiring.submitPairRating)
        submitSignalementRoute(wiring.submitSignalement)
        signalementQueueRoute(wiring.listSignalements, wiring.decideSignalement)
        signalementHistoryRoute(wiring.listHandledSignalements)
        signalementUndoRoute(wiring.undoSignalement)
        undoActionRoute(wiring.undoAction)
        getCurrentCampaignRoute(wiring.getCurrentCampaign)
        lemmaMetaRoute(wiring.getLemmaMeta)
        meProgressRoute(wiring.userProgress)
        meContributionsRoute(wiring.items)
        mePreferencesRoute(wiring.proposedBy)
    }
}

// null (absent vs null are distinct on the wire) and encodeDefaults keep all required fields present — ADR-0003 §6.
internal val WIRE_JSON: Json =
    Json {
        prettyPrint = false
        ignoreUnknownKeys = true
        explicitNulls = true // null ("not yet") must appear on wire; absence ≠ null (ADR-0003 §6)
        encodeDefaults = true
    }

// Responds with RFC 7807 application/problem+json, bypassing ContentNegotiation which would produce application/json.
internal suspend fun ApplicationCall.respondProblem(
    status: HttpStatusCode,
    problem: ProblemDetails,
) = respondText(
    text = WIRE_JSON.encodeToString(ProblemDetails.serializer(), problem),
    contentType = ContentType.parse("application/problem+json"),
    status = status,
)

// Browser reads omit X-Request-Id to avoid a CORS preflight, so the id is minted here when absent.
internal fun Application.installSurveyRequestLogging() {
    install(CallId) {
        header(HttpHeaders.XRequestId)
        generate { UUID.randomUUID().toString() }
        verify { it.isNotEmpty() && it.length <= 128 }
        replyToHeader(HttpHeaders.XRequestId)
    }

    install(CallLogging) {
        level = Level.INFO
        callIdMdc("correlation_id")
    }
}

// Kept byte-identical across all five service modules; Timing-Allow-Origin per ADR-0089 §6.
internal fun Application.installSurveyDefaultHeaders() {
    install(DefaultHeaders) {
        header("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
        header("X-Content-Type-Options", "nosniff")
        header("Referrer-Policy", "strict-origin-when-cross-origin")
        header("X-Frame-Options", "DENY")
        header(HttpHeaders.Server, "WordSparrow")
        header("Timing-Allow-Origin", "https://wordsparrow.io https://www.wordsparrow.io")
    }
}

internal fun Application.installSurveyErrorAnswers() {
    install(StatusPages) {
        // RFC 7807 catch-all per ADR-0003 §6.
        exception<IllegalArgumentException> { call, _ -> call.respondUnreadable() }
        exception<BadRequestException> { call, _ -> call.respondUnreadable() }
        exception<ContentTransformationException> { call, _ -> call.respondUnreadable() }
        exception<URLDecodeException> { call, _ -> call.respondUnreadable() }
        exception<Throwable> { call, cause ->
            call.application.environment.log
                .error("unhandled_exception", cause)
            val problem =
                ProblemDetails(
                    type = "about:blank",
                    title = "internal error",
                    status = HttpStatusCode.InternalServerError.value,
                    detail = "An unexpected error occurred.",
                    instance = call.request.local.uri,
                )
            call.respondText(
                text = WIRE_JSON.encodeToString(ProblemDetails.serializer(), problem),
                contentType = ContentType.parse("application/problem+json"),
                status = HttpStatusCode.InternalServerError,
            )
        }
    }
}

internal fun Application.installSurveyCors(config: SurveyApiConfig) {
    install(CORS) {
        for (origin in config.allowedOrigins) {
            val parsed = parseOrigin(origin)
            if (parsed != null) {
                allowHost(parsed.hostPort, schemes = listOf(parsed.scheme))
            }
        }
        // PATCH on /v1/me/preferences (Ktor allows GET/POST/HEAD by default).
        allowMethod(HttpMethod.Patch)

        // ADR-0048: wildcard predicate echoes request headers verbatim; never emits literal "*".
        allowHeaders { true }

        allowCredentials = true
        allowNonSimpleContentTypes = true
        maxAgeInSeconds = 600
    }
}

private data class ParsedOrigin(
    val scheme: String,
    val hostPort: String,
)

// Splits "https://host" → ("https", "host"); returns null for unparseable input.
private fun parseOrigin(raw: String): ParsedOrigin? {
    val idx = raw.indexOf("://")
    if (idx <= 0) return null
    val scheme = raw.substring(0, idx)
    val rest = raw.substring(idx + 3).trimEnd('/')
    if (rest.isBlank()) return null
    return ParsedOrigin(scheme = scheme, hostPort = rest)
}

private suspend fun ApplicationCall.respondUnreadable() {
    val problem =
        ProblemDetails(
            type = "about:blank",
            title = "invalid request",
            status = HttpStatusCode.BadRequest.value,
            detail = "La requête est illisible ou incomplète.",
            instance = request.local.uri,
        )
    respondText(
        text = WIRE_JSON.encodeToString(ProblemDetails.serializer(), problem),
        contentType = ContentType.parse("application/problem+json"),
        status = HttpStatusCode.BadRequest,
    )
}
