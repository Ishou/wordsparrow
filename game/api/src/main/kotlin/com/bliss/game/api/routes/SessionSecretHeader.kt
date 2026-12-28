package com.bliss.game.api.routes

import com.bliss.game.api.dto.ProblemDetails
import com.bliss.game.domain.SessionSecret
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.response.respondText
import kotlinx.serialization.json.Json

internal const val SESSION_SECRET_MISMATCH_TYPE = "https://bliss.example/errors/session-secret-mismatch"

/** Throws [IllegalArgumentException] on a malformed value, which StatusPages answers with a 400. */
internal fun ApplicationCall.sessionSecret(): SessionSecret? = request.headers["X-Session-Secret"]?.let(::SessionSecret)

internal suspend fun ApplicationCall.respondSessionSecretMismatch() {
    val problem =
        ProblemDetails(
            type = SESSION_SECRET_MISMATCH_TYPE,
            title = "Session refusée",
            status = HttpStatusCode.Forbidden.value,
            detail = "Cette session appartient à un autre navigateur.",
            instance = request.local.uri,
        )
    respondText(
        text = Json.encodeToString(ProblemDetails.serializer(), problem),
        contentType = ContentType.parse("application/problem+json"),
        status = HttpStatusCode.Forbidden,
    )
}
