package com.bliss.game.api.routes

import com.bliss.game.api.LiveRaces
import com.bliss.game.api.LobbyRooms
import com.bliss.game.api.LobbyUseCases
import com.bliss.game.api.PresencePosition
import com.bliss.game.api.SessionManager
import com.bliss.game.api.WordRechecks
import com.bliss.game.api.auth.CALLER
import com.bliss.game.api.auth.verifiedCaller
import com.bliss.game.api.dto.ClientToServerFrame
import com.bliss.game.api.dto.ServerToClientFrame
import com.bliss.game.api.settledBefore
import com.bliss.game.api.unchecked
import com.bliss.game.api.wasBehind
import com.bliss.game.application.auth.CookieVerifier
import com.bliss.game.application.auth.WhoAmI
import com.bliss.game.application.lobby.LobbyWriteCoordinator
import com.bliss.game.application.ports.AccountDeletedException
import com.bliss.game.application.ports.LobbyEvent
import com.bliss.game.application.ports.LobbyRepository
import com.bliss.game.application.ports.PuzzleFetchException
import com.bliss.game.application.usecases.PresenceAggregator
import com.bliss.game.application.usecases.SessionSecrets
import com.bliss.game.application.usecases.UseCaseError
import com.bliss.game.application.usecases.UseCaseOutcome
import com.bliss.game.domain.GridConfig
import com.bliss.game.domain.Letter
import com.bliss.game.domain.Lobby
import com.bliss.game.domain.LobbyId
import com.bliss.game.domain.LobbyMode
import com.bliss.game.domain.PlayerId
import com.bliss.game.domain.Position
import com.bliss.game.domain.Pseudonym
import com.bliss.game.domain.RaceEvent
import com.bliss.game.domain.SessionId
import com.bliss.game.domain.SessionSecret
import com.bliss.game.domain.UserId
import io.ktor.http.HttpStatusCode
import io.ktor.server.application.createRouteScopedPlugin
import io.ktor.server.application.install
import io.ktor.server.response.respond
import io.ktor.server.routing.Route
import io.ktor.server.routing.route
import io.ktor.server.websocket.DefaultWebSocketServerSession
import io.ktor.server.websocket.webSocket
import io.ktor.websocket.CloseReason
import io.ktor.websocket.Frame
import io.ktor.websocket.close
import io.ktor.websocket.readText
import io.ktor.websocket.send
import kotlinx.coroutines.CoroutineExceptionHandler
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import org.slf4j.LoggerFactory
import java.time.Instant
import java.util.UUID
import kotlin.time.Duration
import kotlin.time.Duration.Companion.seconds

private val log = LoggerFactory.getLogger("com.bliss.game.api.routes.LobbyWebSocketRoute")

internal val ROUTE_JSON: Json =
    Json {
        prettyPrint = false
        ignoreUnknownKeys = true
        explicitNulls = true
        encodeDefaults = true
        classDiscriminator = "type"
    }

/** ADR-0018 §5: a closed socket reserves the player's slot for this long before it's freed. */
internal val DEFAULT_RECONNECT_GRACE: Duration = 30.seconds

/** ADR-0113: pause on the win screen before the co-op room auto-restarts a fresh game. */
internal val REMATCH_AUTO_START_DELAY: Duration = 10.seconds

/**
 * `/v1/lobbies/{lobbyId}/ws` — the real-time half of the multiplayer feature
 * (ADR-0018, AsyncAPI catalog in `game/api/asyncapi.yaml`).
 *
 * Lifecycle per connection:
 *  1. Validate `{lobbyId}` (path param). Reject malformed input with an error
 *     frame and a close before the session is registered.
 *  2. Verify the lobby exists. Otherwise: error frame + close.
 *  3. Register the session, send a `lobbyState` snapshot to this socket only.
 *  4. Read text frames in a loop. Each frame is deserialized to a
 *     [ClientToServerFrame] and dispatched to the matching use case.
 *     [UseCaseOutcome.Success] events are mapped to wire frames and
 *     broadcast; [UseCaseOutcome.Failure] sends a single error frame to
 *     the originator only.
 *  5. On close (any reason), unregister and check whether ANY other socket
 *     for the same account is still attached (multi-tab / second device /
 *     quick reload; ADR-0066 (e) grace-by-PlayerId).
 *     If yes — no broadcast: the slot is still held. If no — schedule the
 *     ADR-0018 §5 30s reconnect grace; once it elapses with the player still
 *     absent and the game not started, dispatch [LobbyUseCases.leaveLobby] (which removes the player
 *     from the authoritative lobby state and emits a `playerLeft` event)
 *     and broadcast the resulting frames. Earlier, the route fired a bare
 *     `playerLeft` immediately on every disconnect — which (a) ignored the
 *     30 s reconnect window, (b) did not free the slot server-side
 *     (the `Lobby` aggregate kept the player), and (c) made every other
 *     tab of the same browser look like it had vanished. Symptom captured
 *     in the field: "mobile saw 1 joueur, web saw 3 joueurs" after a
 *     same-browser tab close.
 */
fun Route.lobbyWebSocketRoute(
    sessionManager: SessionManager,
    useCases: LobbyUseCases,
    repo: LobbyRepository,
    secrets: SessionSecrets,
    races: LiveRaces,
    coordinator: LobbyWriteCoordinator,
    presenceAggregator: PresenceAggregator? = null,
    backgroundScope: CoroutineScope = defaultBackgroundScope,
    reconnectGrace: Duration = DEFAULT_RECONNECT_GRACE,
    rematchDelay: Duration = REMATCH_AUTO_START_DELAY,
    cookieVerifier: CookieVerifier? = null,
    recheckPause: Duration = WordRechecks.PAUSE,
) {
    val rechecks =
        WordRechecks<LobbyId>(backgroundScope, recheckPause) { lobbyId, cause ->
            log.warn("coop.recheck_failed lobbyId={} cause={}", lobbyId.value, cause)
        }
    val recheckWords = { lobbyId: LobbyId, atOnce: Boolean ->
        rechecks.ask(lobbyId, if (atOnce) Duration.ZERO else recheckPause, { sessionManager.connectedCount(lobbyId) > 0 }) {
            val outcome = useCases.updateCell.recheck(lobbyId, races.rooms.sharedTurn(lobbyId))
            if (outcome.settledBefore()) races.rooms.catchUp(lobbyId)
            scheduleRematchIfSolved(outcome, backgroundScope, sessionManager, races.rooms, useCases, lobbyId, rematchDelay)
            !outcome.unchecked()
        }
    }
    // As at sign-in, in this lobby alone: a session holds one seat, so the guest seat of this browser becomes the account's.
    val signIn: suspend (LobbyId, SessionId, WhoAmI) -> Unit = { lobbyId, sessionId, account ->
        if (repo.findById(lobbyId)?.hasJoined(PlayerId.of(null, sessionId)) == true) {
            coordinator
                .withUserLock(account.userId) { repo.rebindAnonSeats(it, sessionId, account.userId, account.displayName, lobbyId) }
                .forEach { races.rooms.snapshot(it) }
        }
    }
    val route =
        route("/v1/lobbies/{lobbyId}/ws") {
            install(refusedWhile { sessionManager.leaving })
            cookieVerifier?.let { install(verifiedCaller(it)) }
        }
    route.webSocket {
        val lobbyId = parseLobbyIdOrClose() ?: return@webSocket

        val current = repo.findById(lobbyId)
        if (current == null) {
            sendError("Salon introuvable", "Aucun salon avec l'identifiant ${lobbyId.value} n'existe.", status = 404)
            close(CloseReason(CloseReason.Codes.VIOLATED_POLICY, "lobby not found"))
            return@webSocket
        }

        sessionManager.register(lobbyId, this)
        // A handshake under way when the server began to leave.
        if (sessionManager.leaving) close(CloseReason(CloseReason.Codes.SERVICE_RESTART, "restart"))

        // Server-verified identity for the authed rejoin arms — never from a client frame (ADR-0066 (b)).
        val whoAmI = call.attributes.getOrNull(CALLER)
        val verifiedUserId: UserId? = whoAmI?.userId
        verifiedUserId?.let { sessionManager.bindUserId(lobbyId, this, it) }
        // Initial snapshot to this socket only — bootstrap signal for the UI.
        // Carries the current ephemeral presence map so a refreshing client
        // sees peer cursors immediately, before any cellFocus traffic flows.
        races.rooms.snapshotTo(lobbyId, this)

        // Track the player's identity once they joinLobby so we can synthesize
        // a playerLeft broadcast on disconnect even if they never sent leaveLobby.
        var memberSessionId: String? = null
        // Kept after a voluntary departure, which ends the one above.
        var lastSessionId: String? = null

        try {
            for (frame in incoming) {
                if (frame !is Frame.Text) continue
                // Told that it has no seat, and not closed yet.
                if (!sessionManager.isRegistered(lobbyId, this)) continue
                val parsed = parseFrameOrError(frame.readText()) ?: continue
                memberSessionId =
                    handleFrame(
                        parsed,
                        lobbyId,
                        useCases,
                        secrets,
                        races,
                        sessionManager,
                        this,
                        memberSessionId,
                        presenceAggregator,
                        whoAmI,
                        signIn,
                        backgroundScope,
                        rematchDelay,
                        recheckWords,
                    )
                memberSessionId?.let { lastSessionId = it }
            }
        } finally {
            val restarting = sessionManager.leaving
            val racer =
                sessionManager.recipientOf(lobbyId, this)?.takeIf { !restarting && it.proved && sessionManager.isRace(lobbyId) }?.playerId
            // Before the connection goes, so that a start at this moment does not leave the player out.
            val loss = racer?.let { races.rooms.lost(lobbyId, it) }
            val boundSessionId = sessionManager.unregister(lobbyId, this)
            // Without a seat its player is not awaited, and the others have been told.
            if (boundSessionId == null) lastSessionId?.let { presenceAggregator?.forget(SessionId(it)) }
            races.rooms.disconnected(lobbyId)
            if (loss != null) {
                backgroundScope.launch {
                    delay(reconnectGrace)
                    if (!sessionManager.leaving) races.rooms.absent(lobbyId, racer, loss)
                }
            }
            if (boundSessionId != null && !restarting) {
                // connectionLost fires here; playerLeft is scheduled by the grace coroutine.
                presenceAggregator?.recordDisconnect(lobbyId, SessionId(boundSessionId))
                scheduleReconnectGrace(
                    backgroundScope = backgroundScope,
                    sessionManager = sessionManager,
                    rooms = races.rooms,
                    useCases = useCases,
                    repo = repo,
                    lobbyId = lobbyId,
                    sessionId = boundSessionId,
                    userId = verifiedUserId,
                    grace = reconnectGrace,
                )
            }
        }
    }
}

private fun refusedWhile(leaving: () -> Boolean) =
    createRouteScopedPlugin("RefusedWhileLeaving") {
        onCall { call -> if (leaving()) call.respond(HttpStatusCode.ServiceUnavailable) }
    }

private suspend fun DefaultWebSocketServerSession.parseLobbyIdOrClose(): LobbyId? {
    val raw = call.parameters["lobbyId"]
    if (raw == null) {
        sendError("Identifiant de salon manquant", "Le paramètre lobbyId est obligatoire.")
        close(CloseReason(CloseReason.Codes.CANNOT_ACCEPT, "missing lobbyId"))
        return null
    }
    return try {
        LobbyId(raw)
    } catch (cause: IllegalArgumentException) {
        sendError("Identifiant de salon invalide", cause.message ?: "lobbyId n'est pas valide")
        close(CloseReason(CloseReason.Codes.CANNOT_ACCEPT, "invalid lobbyId"))
        null
    }
}

private suspend fun DefaultWebSocketServerSession.parseFrameOrError(text: String): ClientToServerFrame? =
    try {
        ROUTE_JSON.decodeFromString(ClientToServerFrame.serializer(), text)
    } catch (cause: SerializationException) {
        sendError("Trame malformée", cause.message ?: "la trame n'a pas pu être désérialisée")
        null
    } catch (cause: IllegalArgumentException) {
        sendError("Trame invalide", cause.message ?: "la trame n'a pas passé la validation")
        null
    }

private suspend fun DefaultWebSocketServerSession.handleFrame(
    parsed: ClientToServerFrame,
    lobbyId: LobbyId,
    useCases: LobbyUseCases,
    secrets: SessionSecrets,
    races: LiveRaces,
    sessionManager: SessionManager,
    session: DefaultWebSocketServerSession,
    memberSessionId: String?,
    presenceAggregator: PresenceAggregator?,
    whoAmI: WhoAmI?,
    signIn: suspend (LobbyId, SessionId, WhoAmI) -> Unit,
    backgroundScope: CoroutineScope,
    rematchDelay: Duration,
    recheckWords: (LobbyId, Boolean) -> Unit,
): String? {
    val verifiedUserId = whoAmI?.userId
    val effectiveId =
        if (memberSessionId.isNullOrEmpty()) null else memberSessionId
    val inRace = sessionManager.isRace(lobbyId)
    return when (parsed) {
        is ClientToServerFrame.JoinLobby ->
            dispatchJoin(parsed, lobbyId, useCases, secrets, races, sessionManager, session, whoAmI, signIn)
                // The server that wrote the letters may have gone before it checked their words.
                ?.also { if (!inRace) recheckWords(lobbyId, true) }
                ?: effectiveId
        is ClientToServerFrame.RenameSelf -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            // Pseudonym.of() throws IllegalArgumentException for over-length /
            // empty / whitespace-only input. Catching here turns the throw into
            // a structured error frame so the UI can surface it inline; without
            // this catch the exception used to propagate, terminate the incoming
            // loop, and close the socket — leaving the user staring at an
            // unchanged value with no feedback (the "renames silently fail" bug).
            val pseudo =
                try {
                    Pseudonym.of(parsed.newPseudonym)
                } catch (cause: IllegalArgumentException) {
                    sendInvalidPseudonym(cause.message ?: "pseudonym failed validation")
                    return memberSessionId
                }
            val renamed =
                dispatch(lobbyId, sessionManager, races.rooms) {
                    // Account-scoped seat resolution (ADR-0066 (e)): authed -> verified userId, anon -> sessionId. Never from a client frame.
                    useCases.renameSelf(lobbyId, SessionId(sid), PlayerId.of(verifiedUserId, SessionId(sid)), pseudo)
                }
            if (inRace && renamed) races.rooms.changed(lobbyId)
            memberSessionId
        }
        is ClientToServerFrame.SetGridConfig -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val outcome =
                useCases.setGridConfig(
                    lobbyId,
                    SessionId(sid),
                    GridConfig(parsed.width, parsed.height),
                    verifiedUserId,
                )
            handleOutcome(outcome, lobbyId, sessionManager, races.rooms)
            memberSessionId
        }
        is ClientToServerFrame.SetMode -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val mode =
                LobbyMode.entries.find { it.name == parsed.mode } ?: run {
                    sendError("Mode inconnu", "Le mode doit être TOGETHER ou RACE.")
                    return memberSessionId
                }
            dispatch(lobbyId, sessionManager, races.rooms) {
                races.setMode(lobbyId, SessionId(sid), mode, verifiedUserId)
            }
            memberSessionId
        }
        is ClientToServerFrame.GiveUp -> {
            effectiveId ?: run {
                sendNotJoined()
                return memberSessionId
            }
            val puzzleId = parsePuzzleId(parsed.puzzleId) { return memberSessionId }
            // Outside a race there is nothing to give up, and the race itself says so.
            sessionManager.racerOn(lobbyId, session)?.let { sendRefusal(races.giveUp(it, puzzleId)) }
            memberSessionId
        }
        ClientToServerFrame.StartGame -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            if (inRace) {
                orNoGrid { sendRefusal(races.start(lobbyId, SessionId(sid), verifiedUserId)) }
                return memberSessionId
            }
            orNoGrid {
                dispatch(lobbyId, sessionManager, races.rooms) {
                    useCases.startGame(lobbyId, SessionId(sid), verifiedUserId)
                }
            }
            memberSessionId
        }
        is ClientToServerFrame.CellUpdate -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val letter =
                try {
                    parsed.letter?.let { Letter(it.single()) }
                } catch (_: Exception) {
                    sendError("Lettre invalide", "La lettre doit être un caractère majuscule A-Z ou null.")
                    return memberSessionId
                }
            val puzzleId = parsed.puzzleId?.let { raw -> parsePuzzleId(raw) { return memberSessionId } }
            val racer = if (inRace) sessionManager.racerOn(lobbyId, session) else null
            if (racer != null) {
                sendRefusal(races.write(racer, Position(parsed.row, parsed.column), letter, puzzleId))
                presenceAggregator?.recordKeystroke(lobbyId, racer.sessionId)
                return memberSessionId
            }
            val outcome =
                useCases.updateCell(
                    lobbyId,
                    SessionId(sid),
                    // Account-scoped lock attribution (ADR-0066 (e)): authed -> verified userId, anon -> sessionId. Never from a client frame.
                    PlayerId.of(verifiedUserId, SessionId(sid)),
                    Position(parsed.row, parsed.column),
                    letter,
                    puzzleId,
                    turn = races.rooms.sharedTurn(lobbyId),
                )
            if (outcome is UseCaseOutcome.Failure) send(encode(outcome.error.toErrorFrame()))
            if (outcome.wasBehind()) races.rooms.catchUp(lobbyId)
            // ADR-0113: a completed co-op grid arms the server-driven 10s auto-restart on the same room.
            scheduleRematchIfSolved(outcome, backgroundScope, sessionManager, races.rooms, useCases, lobbyId, rematchDelay)
            if (outcome.unchecked()) recheckWords(lobbyId, false)
            // rising typing edge; trailing edge fires from tickOnce after the configured gap.
            presenceAggregator?.recordKeystroke(lobbyId, SessionId(sid))
            memberSessionId
        }
        is ClientToServerFrame.CellFocus -> {
            // Pure presence signal (ADR-0018 §9). No domain mutation: we just
            // record the cursor in [SessionManager.presenceState] and rebroadcast
            // to every lobby member (including the sender — keeps the wire
            // symmetric with `cellUpdated`, and lets the sender confirm the
            // server saw their cursor). Carries no domain meaning, so we skip
            // the use-case dispatch entirely.
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val position = PresencePosition(parsed.row, parsed.column, parsed.direction)
            // In a race the others would learn nothing but the pace of this player (ADR-0133 §2).
            if (!inRace) {
                sessionManager.recordPresence(lobbyId, sid, position)
                sessionManager.broadcastPresence(lobbyId, sid, position)
            }
            // focus is activity for the idle timer but does not fire a typing edge.
            presenceAggregator?.recordFocus(lobbyId, SessionId(sid))
            memberSessionId
        }
        ClientToServerFrame.RotateCode -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            dispatch(lobbyId, sessionManager, races.rooms) {
                useCases.rotateCode(lobbyId, SessionId(sid), verifiedUserId)
            }
            memberSessionId
        }
        is ClientToServerFrame.RemovePlayer -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val removed =
                try {
                    PlayerId(parsed.playerId)
                } catch (_: IllegalArgumentException) {
                    sendError("Joueur inconnu", "playerId doit être un UUID.")
                    return memberSessionId
                }
            sendRefusal(races.remove(lobbyId, SessionId(sid), verifiedUserId, removed))
            memberSessionId
        }
        is ClientToServerFrame.Rematch -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val puzzleId = parsed.puzzleId?.let { raw -> parsePuzzleId(raw) { return memberSessionId } }
            if (inRace) {
                orNoGrid { sendRefusal(races.start(lobbyId, SessionId(sid), verifiedUserId, puzzleId)) }
                return memberSessionId
            }
            orNoGrid {
                dispatch(lobbyId, sessionManager, races.rooms) {
                    useCases.rematch(lobbyId, SessionId(sid), userId = verifiedUserId)
                }
            }
            memberSessionId
        }
        is ClientToServerFrame.ReturnToSalon -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            val puzzleId = parsed.puzzleId?.let { raw -> parsePuzzleId(raw) { return memberSessionId } }
            val returned =
                dispatch(lobbyId, sessionManager, races.rooms) {
                    useCases.returnToSalon(lobbyId, SessionId(sid), verifiedUserId, puzzleId)
                }
            // Stops the countdown.
            if (inRace && returned) races.rooms.changed(lobbyId)
            memberSessionId
        }
        ClientToServerFrame.LeaveLobby -> {
            val sid =
                effectiveId ?: run {
                    sendNotJoined()
                    return memberSessionId
                }
            // ADR-0098 §2: the explicit Quitter frame relinquishes ownership when the caller is the owner; a non-owner's seat is just dropped, same as the disconnect-grace path.
            val relinquished = useCases.relinquishOwnership(lobbyId, SessionId(sid), verifiedUserId)
            val outcome =
                if (relinquished is UseCaseOutcome.Failure && relinquished.error == UseCaseError.NotOwner) {
                    useCases.leaveLobby(lobbyId, SessionId(sid), PlayerId.of(verifiedUserId, SessionId(sid)))
                } else {
                    relinquished
                }
            handleOutcome(outcome, lobbyId, sessionManager, races.rooms)
            if (relinquished is UseCaseOutcome.Success) {
                races.rooms.announce(lobbyId, ServerToClientFrame.OwnershipChanged(lobbyId.value, null, null))
            }
            if (inRace && outcome is UseCaseOutcome.Success) races.rooms.changed(lobbyId, RaceEvent.DEPARTURE)
            // Returning null here only prevents a grace timer when the session
            // was never bound (unregister returns null AND memberSessionId is
            // null → finally skips scheduleReconnectGrace). For a player who
            // completed joinLobby, unregister always returns the bound sessionId
            // so a grace coroutine still fires; the grace-path leaveLobby returns
            // Failure(PlayerNotInLobby) once the seat is gone, which
            // scheduleReconnectGrace silently swallows — no double broadcast.
            null
        }
    }
}

private suspend fun DefaultWebSocketServerSession.dispatchJoin(
    parsed: ClientToServerFrame.JoinLobby,
    lobbyId: LobbyId,
    useCases: LobbyUseCases,
    secrets: SessionSecrets,
    races: LiveRaces,
    sessionManager: SessionManager,
    session: DefaultWebSocketServerSession,
    whoAmI: WhoAmI?,
    signIn: suspend (LobbyId, SessionId, WhoAmI) -> Unit,
): String? {
    val sid =
        try {
            SessionId(parsed.sessionId)
        } catch (cause: IllegalArgumentException) {
            sendError("Identifiant de session invalide", cause.message ?: "sessionId n'est pas valide")
            return null
        }
    val pseudo =
        try {
            Pseudonym.of(parsed.pseudonym)
        } catch (cause: IllegalArgumentException) {
            sendInvalidPseudonym(cause.message ?: "pseudonym failed validation")
            return null
        }
    val secret =
        try {
            parsed.sessionSecret?.let(::SessionSecret)
        } catch (cause: IllegalArgumentException) {
            sendError("Secret de session invalide", cause.message ?: "sessionSecret n'est pas valide")
            return null
        }
    if (!secrets.acceptsAndRemembers(sid, secret)) {
        send(encode(UseCaseError.SessionSecretMismatch.toErrorFrame()))
        return null
    }
    // Server-verified identity from connect-time cookie verification — the client join frame carries no userId, and an authed seat takes the verified account name over parsed.pseudonym (ADR-0066 (b) + 2026-07-14 amendment).
    val proved = whoAmI != null || secret != null
    val outcome =
        try {
            whoAmI?.let { signIn(lobbyId, sid, it) }
            useCases.joinLobby(lobbyId, sid, pseudo, parsed.code, whoAmI?.userId, whoAmI?.displayName, proved)
        } catch (_: AccountDeletedException) {
            UseCaseOutcome.Failure(UseCaseError.WrongCode)
        }
    return if (outcome is UseCaseOutcome.Success) {
        // Bind the socket to the player's sessionId so a subsequent
        // disconnect can answer "is another tab of this browser still
        // here?" — a multi-tab close must NOT broadcast `playerLeft`
        // when the player is still represented by another live socket.
        // Bound before anything is sent: a connection lost from here on frees the seat after the grace.
        sessionManager.bindSession(lobbyId, session, sid.value, proved)
        val racer = if (sessionManager.isRace(lobbyId)) sessionManager.racerOn(lobbyId, session) else null
        racer?.let { races.enter(it) }
        handleOutcome(outcome, lobbyId, sessionManager, races.rooms)
        // The connect-time snapshot predates the seat; this one names the caller as connected, and converges a second device (ADR-0066 (e)).
        races.rooms.joined(lobbyId, session)
        // A seat taken back broadcasts no event, so this is what tells the others that its player is here again.
        if (outcome.result.events.none { it is LobbyEvent.PlayerJoined }) {
            sessionManager.getPresence(lobbyId)[sid.value]?.let { sessionManager.broadcastPresence(lobbyId, sid.value, it) }
        }
        racer?.let { races.arrived(it) }
        sid.value
    } else {
        handleOutcome(outcome, lobbyId, sessionManager, races.rooms)
        null
    }
}

/** The player behind [session] in a race; null before joinLobby. */
private fun SessionManager.racerOn(
    lobbyId: LobbyId,
    session: DefaultWebSocketServerSession,
): LiveRaces.Racer? = recipientOf(lobbyId, session)?.let { LiveRaces.Racer(lobbyId, it.sessionId, it.playerId, it.proved) }

private suspend inline fun DefaultWebSocketServerSession.parsePuzzleId(
    raw: String,
    refused: () -> Nothing,
): UUID =
    try {
        UUID.fromString(raw)
    } catch (_: IllegalArgumentException) {
        sendError("Grille inconnue", "puzzleId doit être un UUID.")
        refused()
    }

/** Whoever must hear of a success has already been told. */
private suspend fun DefaultWebSocketServerSession.sendRefusal(outcome: UseCaseOutcome<*>) {
    if (outcome is UseCaseOutcome.Failure) send(encode(outcome.error.toErrorFrame()))
}

/** The grid is fetched before the lobby changes, so a [start] without one leaves the lobby as it was. */
private suspend fun DefaultWebSocketServerSession.orNoGrid(start: suspend () -> Unit) =
    try {
        start()
    } catch (cause: PuzzleFetchException) {
        log.warn("lobby.start_without_grid cause={}", cause.javaClass.name)
        sendError("Grille indisponible", "La grille n’a pas pu être préparée. Réessaie dans un instant.", status = 503)
    }

private suspend fun <T> DefaultWebSocketServerSession.dispatch(
    lobbyId: LobbyId,
    sessionManager: SessionManager,
    rooms: LobbyRooms,
    block: suspend () -> UseCaseOutcome<T>,
): Boolean {
    val outcome = block()
    handleOutcome(outcome, lobbyId, sessionManager, rooms)
    return outcome is UseCaseOutcome.Success
}

private suspend fun <T> DefaultWebSocketServerSession.handleOutcome(
    outcome: UseCaseOutcome<T>,
    lobbyId: LobbyId,
    sessionManager: SessionManager,
    rooms: LobbyRooms,
) {
    when (outcome) {
        is UseCaseOutcome.Success -> {
            rooms.announce(lobbyId, outcome.result.events)
            // GridConfigChanged, ModeChanged and CodeRotated have no dedicated wire frame —
            // re-broadcast the full snapshot so all clients converge on the
            // new lobby fields (per the wire-mapping note in LobbyEvent.kt).
            val needsSnapshot =
                outcome.result.events.any {
                    it is LobbyEvent.GridConfigChanged ||
                        it is LobbyEvent.ModeChanged ||
                        it is LobbyEvent.CodeRotated ||
                        it is LobbyEvent.ReturnedToSalon ||
                        it is LobbyEvent.SeatSetAside
                }
            if (needsSnapshot) rooms.snapshot(lobbyId)
            // The seat set aside may be the last host's, and the snapshot does not say that nobody hosts.
            if (LobbyEvent.SeatSetAside in outcome.result.events) rooms.tellIfWithoutHost(lobbyId)
        }
        is UseCaseOutcome.Failure ->
            send(encode(outcome.error.toErrorFrame()))
    }
}

private suspend fun DefaultWebSocketServerSession.sendNotJoined() {
    send(
        encode(
            protocolErrorFrame(
                title = "Non connecté au salon",
                detail = "Envoyez une trame 'joinLobby' avant toute autre opération.",
                status = 409,
            ),
        ),
    )
}

private suspend fun DefaultWebSocketServerSession.sendError(
    title: String,
    detail: String,
    status: Int = 400,
) {
    send(encode(protocolErrorFrame(title, detail, status)))
}

/**
 * Stable error frame for "pseudonym failed [Pseudonym]'s invariants"
 * (over `MAX_LENGTH`, empty, leading/trailing whitespace). Carries a
 * fixed `errorType` URI so the WaitingRoom can recognize it and surface
 * the message inline next to its inline editor instead of in the
 * generic toast — see ADR-0003 §6 (RFC 7807) and the AsyncAPI ErrorPayload.
 */
private suspend fun DefaultWebSocketServerSession.sendInvalidPseudonym(detail: String) {
    send(
        encode(
            ServerToClientFrame.Error(
                errorType = "https://bliss.example/errors/invalid-pseudonym",
                title = "Pseudonyme invalide",
                detail = detail,
                status = 400,
            ),
        ),
    )
}

/** ADR-0018 §5 grace: after [grace], leaveLobby + broadcast `playerLeft` unless a live socket still maps to the account (ADR-0066 (e) grace-by-PlayerId); short-circuits when a sibling socket is already attached. */
private fun scheduleReconnectGrace(
    backgroundScope: CoroutineScope,
    sessionManager: SessionManager,
    rooms: LobbyRooms,
    useCases: LobbyUseCases,
    repo: LobbyRepository,
    lobbyId: LobbyId,
    sessionId: String,
    userId: UserId?,
    grace: Duration,
) {
    if (sessionManager.isPlayerConnected(lobbyId, sessionId, userId)) {
        // Another device / tab of the same account is still attached — the
        // seat is held; nothing to broadcast and nothing to schedule.
        return
    }
    backgroundScope.launch {
        if (grace > Duration.ZERO) delay(grace)
        // They may be back on the server that takes over, which this one cannot see.
        if (sessionManager.leaving) return@launch
        if (sessionManager.isPlayerConnected(lobbyId, sessionId, userId)) {
            // Reconnected or a sibling device joined inside the window — seat is held.
            return@launch
        }
        try {
            // Resolve the seat by account when authed (robust to which device closed last), else by this socket's session.
            val lobby = repo.findById(lobbyId)
            val seat =
                if (userId !=
                    null
                ) {
                    lobby?.players?.get(PlayerId.of(userId, SessionId(sessionId)))
                } else {
                    lobby?.seatBySession(SessionId(sessionId))
                }
            if (seat != null) {
                val outcome = useCases.leaveLobby(lobbyId, SessionId(sessionId), seat.playerId, onlyWhileWaiting = true)
                if (outcome is UseCaseOutcome.Success) {
                    rooms.announce(lobbyId, outcome.result.events)
                }
            }
            // A missing seat (already removed or lobby gone), or one kept by a started game, is the no-op outcome; nothing to broadcast.
        } catch (cause: Throwable) {
            log.warn(
                "ws.reconnect_grace.leave_failed lobbyId={} sessionId={} cause={}",
                lobbyId.value,
                sessionId,
                cause.message,
            )
        }
    }
}

/** Arms the ADR-0113 auto-restart when [outcome] carries [LobbyEvent.GameSolved]; no-op otherwise. */
private fun <T> scheduleRematchIfSolved(
    outcome: UseCaseOutcome<T>,
    backgroundScope: CoroutineScope,
    sessionManager: SessionManager,
    rooms: LobbyRooms,
    useCases: LobbyUseCases,
    lobbyId: LobbyId,
    rematchDelay: Duration,
) {
    if (outcome !is UseCaseOutcome.Success) return
    if (outcome.result.events.none { it is LobbyEvent.GameSolved }) return
    val solved = outcome.result.value as? Lobby ?: return
    val completedAt = solved.game?.completedAt ?: return
    scheduleRematch(
        backgroundScope = backgroundScope,
        sessionManager = sessionManager,
        rooms = rooms,
        useCases = useCases,
        lobbyId = lobbyId,
        ownerSessionId = solved.ownerSessionId,
        ownerUserId = solved.ownerUserId,
        completedAt = completedAt,
        rematchDelay = rematchDelay,
    )
}

/** Schedules the ADR-0113 10s auto-restart; re-check-guarded like [scheduleReconnectGrace], no job map. */
private fun scheduleRematch(
    backgroundScope: CoroutineScope,
    sessionManager: SessionManager,
    rooms: LobbyRooms,
    useCases: LobbyUseCases,
    lobbyId: LobbyId,
    ownerSessionId: SessionId,
    ownerUserId: UserId?,
    completedAt: Instant,
    rematchDelay: Duration,
) {
    backgroundScope.launch {
        if (rematchDelay > Duration.ZERO) delay(rematchDelay)
        // A game nobody is there for would still count as the host's active one.
        if (sessionManager.provedPlayers(lobbyId).isEmpty()) return@launch
        val outcome =
            try {
                useCases.rematch(lobbyId, ownerSessionId, completedAt, ownerUserId)
            } catch (cause: PuzzleFetchException) {
                log.warn("lobby.auto_restart_without_grid lobbyId={} cause={}", lobbyId.value, cause.javaClass.name)
                return@launch
            }
        if (outcome is UseCaseOutcome.Success) {
            rooms.announce(lobbyId, outcome.result.events)
        }
    }
}

private fun encode(frame: ServerToClientFrame): String = ROUTE_JSON.encodeToString(ServerToClientFrame.serializer(), frame)

/** For the graces and auto-restarts of every lobby: one that fails must not end the others. Tests inject their own. */
internal val defaultBackgroundScope: CoroutineScope =
    CoroutineScope(
        SupervisorJob() + Dispatchers.Default +
            // The type only: a message may quote a player's letters (ADR-0133).
            CoroutineExceptionHandler { _, cause -> log.error("lobby.background_failed cause={}", cause.javaClass.name) },
    )
