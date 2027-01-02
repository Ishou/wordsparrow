// GET /v1/sessions/{sessionId}/lobbies — list a session's lobbies for the
// "My games" surface (ADR-0039). Validates the path param via the
// SessionId value class (UUID v7 enforced in init). RFC 7807 problem
// envelope on validation errors. Always 200 + array (never 404 — empty
// array is the no-lobbies answer per game/api/openapi.yaml).
//
// DELETE /v1/sessions/{sessionId} — RGPD Article 17 erasure (ADR-0039,
// PR #11 of the multiplayer persistence rollout). Three-rule cascade
// applied per lobby; always idempotent, always returns 200 with the
// per-rule counts (zero is a valid success).
//
// DELETE /v1/sessions/{sessionId}/lobbies/{lobbyId} — a guest leaves a game
// from the lists (ADR-0098 amendment 2026-12-30). Always 204.
package com.bliss.game.api.routes

import com.bliss.game.api.LobbyRooms
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.DeleteSessionResponseDto
import com.bliss.game.api.dto.ProblemDetails
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.mapper.toDto
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.usecases.EraseSessionUseCase
import com.bliss.game.application.usecases.FriendGroupUseCases
import com.bliss.game.application.usecases.LeaveAsGuestUseCase
import com.bliss.game.application.usecases.ListLobbiesForSession
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.domain.GroupPlayer
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import io.ktor.http.ContentType
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.application.call
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.route
import kotlinx.serialization.json.Json

private const val INVALID_SESSION_ID_TYPE = "https://bliss.example/errors/invalid-session-id"

fun Route.sessions(
    listLobbies: ListLobbiesForSession,
    leave: LeaveAsGuestUseCase,
    erase: EraseSessionUseCase,
    verifier: CookieVerifier,
    secrets: SessionSecrets,
    groups: FriendGroupUseCases,
    rooms: LobbyRooms,
) {
    route("/v1/sessions") {
        get("{sessionId}/lobbies") {
            val raw = call.parameters["sessionId"].orEmpty()
            val sessionId =
                runCatching { SessionId(raw) }.getOrNull()
                    ?: return@get call.respondSessionProblem(
                        HttpStatusCode.BadRequest,
                        "sessionId invalide",
                        INVALID_SESSION_ID_TYPE,
                        "sessionId doit être un UUID v7",
                    )
            val secret = call.sessionSecret()
            if (!secrets.accepts(sessionId, secret)) return@get call.respondSessionSecretMismatch()
            val summaries = listLobbies(sessionId)
            // Remembered only for a session that holds a seat, so that a plain visit stores nothing.
            if (summaries.isNotEmpty() && !secrets.acceptsAndRemembers(sessionId, secret)) {
                return@get call.respondSessionSecretMismatch()
            }
            call.respond(summaries.map { it.toDto() })
        }
        delete("{sessionId}/lobbies/{lobbyId}") {
            val sessionId =
                runCatching { SessionId(call.parameters["sessionId"].orEmpty()) }.getOrNull()
                    ?: return@delete call.respondSessionProblem(
                        HttpStatusCode.BadRequest,
                        "sessionId invalide",
                        INVALID_SESSION_ID_TYPE,
                        "sessionId doit être un UUID v7",
                    )
            val lobbyId =
                runCatching { LobbyId(call.parameters["lobbyId"].orEmpty()) }.getOrNull()
                    ?: return@delete call.respondSessionProblem(
                        HttpStatusCode.BadRequest,
                        "Identifiant de salon invalide",
                        INVALID_LOBBY_ID_TYPE,
                        "Le paramètre lobbyId doit être un identifiant base58 de 8 caractères.",
                    )
            if (!secrets.accepts(sessionId, call.sessionSecret())) return@delete call.respondSessionSecretMismatch()
            val left = leave(lobbyId, sessionId)
            if (left.events.isNotEmpty()) {
                rooms.announce(lobbyId, left.events)
                if (left.wasHost) rooms.announce(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null))
                rooms.changed(lobbyId, RaceEvent.DEPARTURE)
            }
            call.respond(HttpStatusCode.NoContent)
        }
        delete("{sessionId}") {
            val raw = call.parameters["sessionId"].orEmpty()
            val sessionId =
                runCatching { SessionId(raw) }.getOrNull()
                    ?: return@delete call.respondSessionProblem(
                        HttpStatusCode.BadRequest,
                        "sessionId invalide",
                        INVALID_SESSION_ID_TYPE,
                        "sessionId doit être un UUID v7",
                    )
            if (!secrets.accepts(sessionId, call.sessionSecret())) return@delete call.respondSessionSecretMismatch()
            val userId = verifier.verifyFresh(call.request.cookies[CookieNames.SESSION])?.userId
            val result = rooms.erasing(sessionId, userId) { erase(sessionId, userId) }
            groups.erase(GroupPlayer.Guest(sessionId))
            secrets.forget(sessionId)
            call.respond(
                DeleteSessionResponseDto(
                    deletedLobbies = result.deletedLobbies,
                    // Wire field keeps its ADR-0055 name; a rename is a schema-first change (ADR-0098 §3 vacate now feeds it).
                    transferredLobbies = result.vacatedLobbies,
                    removedPlayerships = result.removedPlayerships,
                    anonymisedEntries = result.anonymisedEntries,
                ),
            )
        }
    }
}

private suspend fun ApplicationCall.respondSessionProblem(
    status: HttpStatusCode,
    title: String,
    type: String,
    detail: String?,
) {
    val problem = ProblemDetails(type, title, status.value, detail, request.local.uri)
    respondText(
        text = Json.encodeToString(ProblemDetails.serializer(), problem),
        contentType = ContentType.parse("application/problem+json"),
        status = status,
    )
}
