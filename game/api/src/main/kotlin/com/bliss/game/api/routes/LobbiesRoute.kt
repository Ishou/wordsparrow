// REST routes for the lobby control plane (game/api/openapi.yaml).
//
// POST /v1/lobbies          — create a new lobby
// GET  /v1/lobbies/{lobbyId} — read current lobby state
//
// Wave F · PR #9. The realtime surface (joinLobby / cellUpdate / etc.) ships
// in PR #10's WebSocket route; both PRs add their mounts inside Module.kt's
// `routing { }` block — the additions are independent lines and merge cleanly.
package com.bliss.game.api.routes

import com.bliss.game.api.LobbyRooms
import com.bliss.game.api.SessionManager
import com.bliss.game.api.auth.CookieNames
import com.bliss.game.api.dto.CreateLobbyRequestDto
import com.bliss.game.api.dto.ProblemDetails
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.mapper.toResponseDto
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.lobby.LobbyWriteCoordinator
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.usecases.ClaimLobbyOwnershipUseCase
import com.bliss.game.application.usecases.CreateLobbyUseCase
import com.bliss.game.application.usecases.LeaveMembershipUseCase
import com.bliss.game.application.usecases.RelinquishOwnershipByUserUseCase
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyCode
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import io.ktor.http.ContentType
import io.ktor.http.HttpHeaders
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.ApplicationCall
import io.ktor.server.request.receive
import io.ktor.server.response.header
import io.ktor.server.response.respond
import io.ktor.server.response.respondText
import io.ktor.server.routing.Route
import io.ktor.server.routing.delete
import io.ktor.server.routing.get
import io.ktor.server.routing.post
import io.ktor.server.routing.route
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json

private const val INVALID_CREATE_TYPE = "https://bliss.example/errors/invalid-lobby-create-request"
internal const val INVALID_LOBBY_ID_TYPE = "https://bliss.example/errors/invalid-lobby-id"
private const val INVALID_LOBBY_CODE_TYPE = "https://bliss.example/errors/invalid-lobby-code"
private const val LOBBY_NOT_FOUND_TYPE = "https://bliss.example/errors/lobby-not-found"
private const val AUTH_REQUIRED_TYPE = "https://bliss.example/errors/auth-required"
private const val CLAIM_FORBIDDEN_TYPE = "https://bliss.example/errors/lobby-claim-forbidden"
private const val RELINQUISH_FORBIDDEN_TYPE = "https://bliss.example/errors/lobby-relinquish-forbidden"
private const val MEMBERSHIP_FORBIDDEN_TYPE = "https://bliss.example/errors/lobby-membership-forbidden"
private const val QUOTA_EXCEEDED_TYPE = "https://bliss.example/errors/active-game-quota-exceeded"

// Subscriber capability that lifts the one-open-lobby quota (ADR-0083); read only from the server-side whoami, never request input.
private const val HOST_UNLIMITED_CAPABILITY = "multiplayer:host-unlimited"

/**
 * `POST /v1/lobbies` + `GET /v1/lobbies/{lobbyId}`. The route owns DTO ↔
 * domain translation and HTTP status / RFC 7807 mapping. `IllegalArgumentException`s
 * thrown by domain value-class init blocks (SessionId, LobbyId)
 * are caught locally so the response carries a typed `type` URI; the
 * StatusPages catch-all in Module.kt is the safety net only.
 */
fun Route.lobbies(
    createLobby: CreateLobbyUseCase,
    claimOwnership: ClaimLobbyOwnershipUseCase,
    relinquishOwnership: RelinquishOwnershipByUserUseCase,
    leaveMembership: LeaveMembershipUseCase,
    repo: LobbyRepository,
    sessionManager: SessionManager,
    cookieVerifier: CookieVerifier,
    coordinator: LobbyWriteCoordinator,
    rooms: LobbyRooms,
) {
    suspend fun Lobby.shown(withCode: Boolean) =
        toResponseDto(sessionManager.getPresence(id), rooms.race(this), withCode, rooms.absentees(this))

    route("/v1/lobbies") {
        post {
            val request =
                try {
                    call.receive<CreateLobbyRequestDto>()
                } catch (cause: SerializationException) {
                    return@post call.respondInvalidCreate("Request body is not a valid CreateLobbyRequest: ${cause.message}")
                }
            val ownerSessionId =
                runCatching { SessionId(request.ownerSessionId).also { require(!it.isReserved()) { "ownerSessionId is reserved" } } }
                    .getOrElse { return@post call.respondInvalidCreate(it.message) }
            val rawCookie = call.request.cookies[CookieNames.SESSION]
            // Hosting is gated (ADR-0083): guests get 0 lobbies. Reject anonymous callers before taking any lock.
            val whoAmI =
                cookieVerifier.verify(rawCookie)
                    ?: return@post call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "La création d'un salon nécessite une connexion.",
                    )

            // Authed create runs inside withUserLock(userId); the host quota check happens inside that lock too (ADR-0083 TOCTOU).
            val lobby =
                coordinator.withUserLock(whoAmI.userId) { _ ->
                    val fresh = cookieVerifier.verifyFresh(rawCookie)
                    if (fresh == null || fresh.userId != whoAmI.userId) {
                        null
                    } else {
                        val hostUnlimited = HOST_UNLIMITED_CAPABILITY in fresh.capabilities
                        try {
                            createLobby(ownerSessionId, fresh.displayName, fresh.userId, hostUnlimited).value
                        } catch (_: AccountDeletedException) {
                            null
                        }
                    }
                }
                    ?: return@post call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Votre session a été invalidée.",
                    )

            call.response.header(HttpHeaders.Location, "/v1/lobbies/${lobby.id.value}")
            // Newly-created lobby has no live WS sessions yet; presence is empty.
            call.respond(HttpStatusCode.Created, lobby.toResponseDto(withCode = true))
        }

        // Claim an ownerless lobby, cookie-authed, no body (ADR-0098 §2/§5).
        post("{lobbyId}/ownership") {
            val raw = call.parameters["lobbyId"].orEmpty()
            val lobbyId =
                runCatching { LobbyId(raw) }
                    .getOrElse {
                        return@post call.respondProblem(
                            HttpStatusCode.BadRequest,
                            "Identifiant de salon invalide",
                            INVALID_LOBBY_ID_TYPE,
                            "Le paramètre lobbyId doit être un identifiant base58 de 8 caractères, reçu : '$raw'.",
                        )
                    }
            val rawCookie = call.request.cookies[CookieNames.SESSION]
            val whoAmI =
                cookieVerifier.verify(rawCookie)
                    ?: return@post call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Reprendre une partie nécessite une connexion.",
                    )

            val outcome: UseCaseOutcome<Lobby>? =
                coordinator.withUserLock(whoAmI.userId) { _ ->
                    val fresh = cookieVerifier.verifyFresh(rawCookie)
                    if (fresh == null || fresh.userId != whoAmI.userId) {
                        null
                    } else {
                        val lobby = repo.findById(lobbyId)
                        // Seat resolved from the verified userId — the claim frame carries no sessionId (ADR-0098 §6).
                        val seat = lobby?.players?.values?.firstOrNull { it.userId == fresh.userId }
                        when {
                            lobby == null -> UseCaseOutcome.Failure(UseCaseError.LobbyNotFound)
                            seat == null -> UseCaseOutcome.Failure(UseCaseError.NotPresentInLobby)
                            else ->
                                claimOwnership(
                                    lobbyId,
                                    seat.sessionId,
                                    fresh.userId,
                                    HOST_UNLIMITED_CAPABILITY in fresh.capabilities,
                                )
                        }
                    }
                }

            when (outcome) {
                null ->
                    call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Votre session a été invalidée.",
                    )
                is UseCaseOutcome.Failure ->
                    when (outcome.error) {
                        UseCaseError.LobbyNotFound ->
                            call.respondProblem(
                                HttpStatusCode.NotFound,
                                "Salon introuvable",
                                LOBBY_NOT_FOUND_TYPE,
                                "Aucun salon pour l'identifiant '${lobbyId.value}'.",
                            )
                        UseCaseError.QuotaExceeded ->
                            call.respondProblem(
                                HttpStatusCode.Conflict,
                                "Limite de parties actives atteinte",
                                QUOTA_EXCEEDED_TYPE,
                                "Vous avez déjà une partie en cours.",
                            )
                        else ->
                            call.respondProblem(
                                HttpStatusCode.Forbidden,
                                "Reprise impossible",
                                CLAIM_FORBIDDEN_TYPE,
                                "Vous ne pouvez pas reprendre ce salon.",
                            )
                    }
                is UseCaseOutcome.Success -> {
                    val lobby = outcome.result.value
                    // Tell peers the game now has an owner so their claim affordance clears (ADR-0098 §2/§6).
                    rooms.announce(
                        lobbyId,
                        ServerToClientFrame.OwnershipChanged(
                            lobbyId = lobbyId.value,
                            newOwnerSessionId = lobby.ownerSessionId.value,
                            newOwnerUserId = lobby.ownerUserId?.value,
                        ),
                    )
                    rooms.changed(lobbyId)
                    call.respond(HttpStatusCode.OK, lobby.shown(withCode = true))
                }
            }
        }

        // Relinquish ownership -> ownerless, cookie-authed by userId, no body (ADR-0098 §2 + 2026-07-08 amendment).
        delete("{lobbyId}/ownership") {
            val raw = call.parameters["lobbyId"].orEmpty()
            val lobbyId =
                runCatching { LobbyId(raw) }
                    .getOrElse {
                        return@delete call.respondProblem(
                            HttpStatusCode.BadRequest,
                            "Identifiant de salon invalide",
                            INVALID_LOBBY_ID_TYPE,
                            "Le paramètre lobbyId doit être un identifiant base58 de 8 caractères, reçu : '$raw'.",
                        )
                    }
            val rawCookie = call.request.cookies[CookieNames.SESSION]
            val whoAmI =
                cookieVerifier.verify(rawCookie)
                    ?: return@delete call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Abandonner la partie nécessite une connexion.",
                    )

            // Authorize on the sticky owner_user_id (ADR-0098 §2): the home-screen caller does not hold the live owner seat.
            val outcome: UseCaseOutcome<Lobby>? =
                coordinator.withUserLock(whoAmI.userId) { _ ->
                    val fresh = cookieVerifier.verifyFresh(rawCookie)
                    if (fresh == null || fresh.userId != whoAmI.userId) {
                        null
                    } else {
                        relinquishOwnership(lobbyId, fresh.userId)
                    }
                }

            when (outcome) {
                null ->
                    call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Votre session a été invalidée.",
                    )
                is UseCaseOutcome.Failure ->
                    when (outcome.error) {
                        UseCaseError.LobbyNotFound ->
                            call.respondProblem(
                                HttpStatusCode.NotFound,
                                "Salon introuvable",
                                LOBBY_NOT_FOUND_TYPE,
                                "Aucun salon pour l'identifiant '${lobbyId.value}'.",
                            )
                        else ->
                            call.respondProblem(
                                HttpStatusCode.Forbidden,
                                "Abandon impossible",
                                RELINQUISH_FORBIDDEN_TYPE,
                                "Vous n'êtes pas le propriétaire de ce salon.",
                            )
                    }
                is UseCaseOutcome.Success -> {
                    val lobby = outcome.result.value
                    // Tell peers the game is now ownerless so their claim affordance appears (ADR-0098 §2/§6); mirrors the WS Quitter path.
                    rooms.announce(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null))
                    rooms.changed(lobbyId)
                    call.respond(HttpStatusCode.OK, lobby.shown(withCode = false))
                }
            }
        }

        // Leave a game from a list -> drop the caller's seat, relinquish-if-owner, destroy-if-defunct (ADR-0098 amendment 2026-07-08 + ADR-0055).
        delete("{lobbyId}/membership") {
            val raw = call.parameters["lobbyId"].orEmpty()
            val lobbyId =
                runCatching { LobbyId(raw) }
                    .getOrElse {
                        return@delete call.respondProblem(
                            HttpStatusCode.BadRequest,
                            "Identifiant de salon invalide",
                            INVALID_LOBBY_ID_TYPE,
                            "Le paramètre lobbyId doit être un identifiant base58 de 8 caractères, reçu : '$raw'.",
                        )
                    }
            val rawCookie = call.request.cookies[CookieNames.SESSION]
            val whoAmI =
                cookieVerifier.verify(rawCookie)
                    ?: return@delete call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Quitter une partie nécessite une session.",
                    )

            // Mirror the relinquish route's TOCTOU posture: re-verify under withUserLock and resolve the caller's seat by verified userId.
            val outcome: UseCaseOutcome<com.bliss.game.application.usecases.MembershipLeaveResult>? =
                coordinator.withUserLock(whoAmI.userId) { _ ->
                    val fresh = cookieVerifier.verifyFresh(rawCookie)
                    if (fresh == null || fresh.userId != whoAmI.userId) {
                        null
                    } else {
                        leaveMembership(lobbyId, fresh.userId)
                    }
                }

            when (outcome) {
                null ->
                    call.respondProblem(
                        HttpStatusCode.Unauthorized,
                        "Authentification requise",
                        AUTH_REQUIRED_TYPE,
                        "Votre session a été invalidée.",
                    )
                is UseCaseOutcome.Failure ->
                    when (outcome.error) {
                        UseCaseError.LobbyNotFound ->
                            call.respondProblem(
                                HttpStatusCode.NotFound,
                                "Salon introuvable",
                                LOBBY_NOT_FOUND_TYPE,
                                "Aucun salon pour l'identifiant '${lobbyId.value}'.",
                            )
                        else ->
                            call.respondProblem(
                                HttpStatusCode.Forbidden,
                                "Sortie impossible",
                                MEMBERSHIP_FORBIDDEN_TYPE,
                                "Vous n'êtes pas membre de ce salon.",
                            )
                    }
                is UseCaseOutcome.Success -> {
                    // Tell any co-player still on the lobby's WebSocket that the caller's seat is gone.
                    rooms.announce(lobbyId, outcome.result.events)
                    // A departing owner leaves the game ownerless; tell peers so their claim affordance appears (ADR-0098 §2/§6), mirroring the relinquish path.
                    if (outcome.result.value.relinquishedOwnership) {
                        rooms.announce(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null))
                    }
                    rooms.changed(lobbyId, RaceEvent.DEPARTURE)
                    call.respond(HttpStatusCode.NoContent)
                }
            }
        }

        get("{lobbyId}") {
            val raw = call.parameters["lobbyId"].orEmpty()
            val lobbyId =
                runCatching { LobbyId(raw) }
                    .getOrElse {
                        return@get call.respondProblem(
                            HttpStatusCode.BadRequest,
                            "Identifiant de salon invalide",
                            INVALID_LOBBY_ID_TYPE,
                            "Le paramètre lobbyId doit être un identifiant base58 de 8 caractères, reçu : '$raw'.",
                        )
                    }

            val lobby = repo.findById(lobbyId)
            if (lobby == null) {
                return@get call.respondProblem(
                    HttpStatusCode.NotFound,
                    "Salon introuvable",
                    LOBBY_NOT_FOUND_TYPE,
                    "Aucun salon pour l'identifiant '${lobbyId.value}'.",
                )
            }
            // Mirror the WebSocket snapshot: REST `GET` rehydrating a refreshing
            // client carries the same ephemeral cursor map so the UI can render
            // peer cursors before the WS handshake completes.
            call.respond(HttpStatusCode.OK, lobby.shown(withCode = false))
        }

        // Lookup-by-code path. Routed under the same `/v1/lobbies` prefix so
        // both reads sit alongside in OpenAPI; the `by-code` literal segment
        // disambiguates from the `{lobbyId}` matcher (Ktor literal segments
        // win over parameterised ones, but order in the file matters too —
        // keeping this below the `{lobbyId}` block is fine because the
        // literal `by-code` cannot be a valid base58 lobbyId).
        get("by-code/{code}") {
            val raw = call.parameters["code"].orEmpty()
            val code =
                runCatching { LobbyCode(raw) }
                    .getOrElse {
                        return@get call.respondProblem(
                            HttpStatusCode.BadRequest,
                            "Code de salon invalide",
                            INVALID_LOBBY_CODE_TYPE,
                            "Le paramètre code doit être 6 caractères alphanumériques (Crockford), reçu : '$raw'.",
                        )
                    }

            val lobby = repo.findByCode(code)
            if (lobby == null) {
                return@get call.respondProblem(
                    HttpStatusCode.NotFound,
                    "Salon introuvable",
                    LOBBY_NOT_FOUND_TYPE,
                    "Aucun salon pour le code '${code.value}'.",
                )
            }
            call.respond(HttpStatusCode.OK, lobby.shown(withCode = true))
        }
    }
}

private suspend fun ApplicationCall.respondInvalidCreate(detail: String?) =
    respondProblem(HttpStatusCode.BadRequest, "Requête de création de salon invalide", INVALID_CREATE_TYPE, detail)

private suspend fun ApplicationCall.respondProblem(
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
